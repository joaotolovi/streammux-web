import { describe, expect, it, vi } from "vitest";
import {
	type Abilities,
	browserName,
	playsHeader,
	readCard,
	writeCard,
} from "./abilities.ts";
import { planMissing, streamToPlay } from "./answer.ts";
import { closedRoute } from "./closed-routes.ts";
import { onlyProfile } from "./first-profile.ts";
import { createHlsRecovery, hlsConfig, startFailed } from "./hls.ts";
import { streamSearch } from "./server.ts";

const FIREFOX =
	"Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:148.0) Gecko/20100101 Firefox/148.0";
const EDGE =
	"Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/147.0.0.0 Safari/537.36 Edg/147.0.0.0";
const IPHONE =
	"Mozilla/5.0 (iPhone; CPU iPhone OS 26_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.2 Mobile/15E148 Safari/604.1";
const ABLE: Abilities = {
	hevc: true,
	av1: false,
	"4k": false,
	hdr: false,
	dv: false,
};

function event(cookie?: string, agent = FIREFOX) {
	return {
		cookies: { get: () => cookie },
		request: new Request("https://app.example/", {
			headers: { "user-agent": agent },
		}),
	} as unknown as Parameters<typeof streamSearch>[0];
}

describe("the browser's card", () => {
	it("survives the cookie", () => {
		const card = {
			id: "0123456789abcdef",
			name: browserName(EDGE),
			plays: playsHeader(ABLE),
		};
		expect(card.plays).toBe("hevc=1,av1=0,4k=0,hdr=0,dv=0");
		expect(readCard(writeCard(card))).toEqual(card);
	});

	it("refuses what could not go into a header", () => {
		expect(readCard(undefined)).toBeNull();
		expect(readCard("%E0%A4%A")).toBeNull();
		expect(
			readCard(encodeURIComponent("0123456789|hevc=1|Chrome\r\nx-evil: 1")),
		).toBeNull();
		expect(readCard("short|hevc=1|Chrome")).toBeNull();
	});

	it("names the browser and the machine", () => {
		expect(browserName(FIREFOX)).toBe("Firefox (Windows)");
		expect(browserName(EDGE)).toBe("Edge (Windows)");
		expect(browserName(IPHONE)).toBe("Safari (iPhone)");
		expect(browserName("curl/8")).toBe("Web");
	});
});

describe("a stream search", () => {
	it("tells StreamMux what this browser plays", () => {
		const cookie = writeCard({
			id: "0123456789abcdef",
			name: "Firefox (Windows)",
			plays: playsHeader(ABLE),
		});
		const { headers } = streamSearch(event(cookie), "account");
		expect(headers["user-agent"]).toMatch(/^StreamMuxWeb\/[\d.]+ \(Mozilla/);
		expect(headers["x-streammux-device"]).toBe("0123456789abcdef");
		expect(headers["x-streammux-plays"]).toBe("hevc=1,av1=0,4k=0,hdr=0,dv=0");
	});

	it("claims nothing for a browser not measured yet, under a stable id", () => {
		const first = streamSearch(event(), "account").headers;
		expect(first["x-streammux-plays"]).not.toContain("=1");
		expect(streamSearch(event(), "account").headers).toEqual(first);
		expect(
			streamSearch(event(), "other").headers["x-streammux-device"],
		).not.toBe(first["x-streammux-device"]);
	});

	it("speaks only to StreamMux", () => {
		const { serves } = streamSearch(event(), "account");
		expect(serves("https://mystreamux.joaotolovi.com/stremio/a/stream")).toBe(
			true,
		);
		expect(serves("https://mystreamux.joaotolovi.com.evil.example/")).toBe(
			false,
		);
		expect(serves("nonsense")).toBe(false);
	});
});

describe("StreamMux's answer", () => {
	const stream = (patch: object) => ({
		url: null,
		externalUrl: null,
		...patch,
	});
	it("means a missing plan when it is only the account's page", () => {
		const upgrade = stream({
			externalUrl: "https://mystreamux.joaotolovi.com/account?upgrade=1",
		});
		expect(planMissing([upgrade] as never)).toBe("owner");
		expect(planMissing([{ ...upgrade, managed: true }] as never)).toBe(
			"managed",
		);
		expect(streamToPlay([upgrade] as never)).toBeNull();
	});

	it("plays the first stream, whatever its hints say", () => {
		const first = stream({ url: "https://a/master.m3u8", notWebReady: true });
		const second = stream({ url: "https://b/master.m3u8" });
		expect(streamToPlay([first, second] as never)).toBe(first);
		expect(planMissing([first] as never)).toBeNull();
		expect(planMissing(undefined)).toBeNull();
	});
});

describe("playback", () => {
	it("opens the film where it is resumed", () => {
		expect(hlsConfig(1234).startPosition).toBe(1234);
		expect(hlsConfig(0).startPosition).toBe(-1);
	});

	it("goes on after a passing error, but not forever", () => {
		let now = 0;
		const hls = {
			levels: [{}],
			startLoad: vi.fn(),
			recoverMediaError: vi.fn(),
		};
		const recover = createHlsRecovery(hls as never, () => now);
		expect(recover({ type: "networkError" } as never)).toBe(true);
		expect(recover({ type: "mediaError" } as never)).toBe(true);
		expect(recover({ type: "networkError" } as never)).toBe(true);
		expect(recover({ type: "networkError" } as never)).toBe(false);
		expect(hls.startLoad).toHaveBeenCalledTimes(2);
		expect(hls.recoverMediaError).toHaveBeenCalledTimes(1);
		now = 61_000;
		expect(recover({ type: "networkError" } as never)).toBe(true);
	});

	it("gives up when the playlist itself never came", () => {
		const recover = createHlsRecovery({ levels: [] } as never);
		expect(recover({ type: "networkError" } as never)).toBe(false);
	});
});

describe("pages this app does not offer", () => {
	it("lead elsewhere", () => {
		expect(closedRoute("/settings/addons")).toBe("/");
		expect(closedRoute("/api/downloads/proxy")).toBe("/");
		expect(closedRoute("/auth/sign-up")).toBe(
			"https://streammux.stream/signup",
		);
		expect(closedRoute("/settings/playback")).toBeNull();
		expect(closedRoute("/partying")).toBeNull();
		expect(closedRoute("/api/events")).toBeNull();
	});
});

describe("onlyProfile", () => {
	const client = () => {
		const replace = vi.fn(async () => undefined);
		return { replace, nuvio: { profiles: { replace } } as never };
	};

	it("creates the first profile of a new account", async () => {
		const { nuvio, replace } = client();
		expect(await onlyProfile(nuvio, [])).toBe(1);
		expect(replace).toHaveBeenCalledOnce();
	});

	it("walks into the only profile, and asks when there is a choice or a PIN", async () => {
		const { nuvio, replace } = client();
		const open = { profile_index: 2, pin_enabled: false };
		expect(await onlyProfile(nuvio, [open])).toBe(2);
		expect(
			await onlyProfile(nuvio, [{ ...open, pin_enabled: true }]),
		).toBeNull();
		expect(await onlyProfile(nuvio, [open, open])).toBeNull();
		expect(replace).not.toHaveBeenCalled();
	});
});

describe("startFailed", () => {
	it("knows StreamMux's notice from a film", () => {
		expect(startFailed(null)).toBe(false);
		expect(startFailed({ other: {} })).toBe(false);
		expect(startFailed({ "stream.streammux.failed": {} })).toBe(true);
	});
});
