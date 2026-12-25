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
import { createHlsRecovery, fitBuffer, hlsConfig, startFailed } from "./hls.ts";
import { addressOf, createStops, createWatch } from "./keeper.ts";
import {
	createRetries,
	createSpotter,
	searchAgainAfter,
	troubleOf,
} from "./retries.ts";
import { streamSearch } from "./server.ts";
import { createSpeedometer, measureDownload, readSpeed } from "./speed.ts";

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

describe("an error is tried again before anybody hears of it", () => {
	it("tells what went wrong", () => {
		const of = (code?: number) =>
			troubleOf({ type: "networkError", response: { code } } as never);
		expect([of(), of(0), of(404), of(410), of(403), of(502)]).toEqual([
			"network",
			"network",
			"gone",
			"gone",
			"plan",
			"server",
		]);
		expect(troubleOf({ type: "mediaError" } as never)).toBe("format");
	});

	it("sees a file that is opened anew without end", () => {
		let now = 0;
		const spot = createSpotter(() => now);
		const reset = {
			type: "mediaError",
			details: "mediaSourceRequiresReset",
			fatal: false,
		} as never;
		const seen = [0, 20_000, 20_200, 20_400, 20_600].map((at) => {
			now = at;
			return spot(reset);
		});
		expect(seen).toEqual([null, null, null, "format", null]);
	});

	it("goes on elsewhere when the same link does not help", () => {
		const tries = createRetries();
		const steps = (trouble: "server" | "gone" | "format" | "refused", n = 6) =>
			Array.from({ length: n }, () => tries.next(trouble, 1).do).join(" ");
		expect(steps("server")).toBe("again again other anew anew giveUp");
		expect(steps("gone", 5)).toBe("again anew anew anew giveUp");
		expect(steps("format", 4)).toBe("again other other giveUp");
		expect(steps("refused", 3)).toBe("anew anew giveUp");
		tries.forget();
		expect(steps("format", 1)).toBe("again");
	});

	it("waits three minutes for a network that is away", () => {
		const tries = createRetries();
		const waits = [0, 1, 3, 7, 15, 25].map(
			(second) => tries.next("network", 1 + second * 1000).afterMs / 1000,
		);
		expect(waits).toEqual([1, 2, 4, 8, 10, 10]);
		expect(tries.next("network", 170_000).do).toBe("again");
		expect(tries.next("network", 181_000).do).toBe("giveUp");
	});

	it("searches a title again", () => {
		expect(searchAgainAfter(0, true)).toBe(2000);
		expect(searchAgainAfter(5, true)).toBeUndefined();
		expect(searchAgainAfter(1, false)).toBe(10_000);
		expect(searchAgainAfter(2, false)).toBeUndefined();
	});
});

describe("a film the network or the browser hardly takes", () => {
	it("is held in memory by weight, not by seconds", () => {
		const config = { maxMaxBufferLength: 600, backBufferLength: 30 };
		const fit = fitBuffer(config);
		fit.loaded(21e6, 4); // 42 Mbps
		const heavy = config.maxMaxBufferLength + config.backBufferLength + 8;
		expect(heavy * 5.25e6).toBeLessThan(145e6);
		expect(config.maxMaxBufferLength).toBeGreaterThan(8);
		fit.full();
		expect(config.maxMaxBufferLength).toBeLessThan(13);
		for (let i = 0; i < 20; i++) {
			fit.full();
		}
		expect(config.maxMaxBufferLength).toBeGreaterThanOrEqual(5);

		const light = { maxMaxBufferLength: 600, backBufferLength: 30 };
		fitBuffer(light).loaded(1.5e6, 4); // 3 Mbps
		expect(light.maxMaxBufferLength).toBeGreaterThan(120);
		expect(light.backBufferLength).toBe(30);
	});

	it("is seen before it stops, and only then", () => {
		const good = createWatch();
		const slow = createWatch();
		for (let i = 0; i < 6; i++) {
			good.loaded(4, 1.2);
			slow.loaded(4, 5);
		}
		expect(good.worried(5, 0, 60)).toBe(false);
		expect(good.worried(0, 3, 60)).toBe(false);
		expect(good.worried(0, 5, 60)).toBe(true);
		expect(good.worried(0, 5, 10)).toBe(false);
		expect(slow.worried(5, 0, 60)).toBe(true);
		expect(createWatch().worried(5, 0, 60)).toBe(false);
	});

	it("is in trouble when short stops keep coming back", () => {
		const stops = createStops();
		stops.stopped(5000, 0); // still settling
		stops.stopped(30_000, 0);
		stops.stopped(60_000, 0);
		expect(stops.often(60_000)).toBe(false);
		stops.stopped(90_000, 0);
		expect(stops.often(91_000)).toBe(true);
		expect(stops.often(151_000)).toBe(false);
		stops.stopped(152_000, 0);
		expect(stops.often(152_000)).toBe(true);
		stops.forget();
		expect(stops.often(152_000)).toBe(false);
	});

	it("asks for what cures it", () => {
		const watch = createWatch();
		for (let i = 0; i < 4; i++) {
			watch.loaded(4, 5);
		}
		const facts = { mbps: 40, aheadMs: 120_000, speed: 5 };
		expect(watch.need(facts, 0)).toEqual({ why: "slow", maxMbps: 25 });
		expect(watch.need({ ...facts, lost: "gone" }, 0)?.why).toBe("source");
		expect(watch.need({ ...facts, aheadMs: 0, speed: 0.6 }, 0)?.why).toBe(
			"source",
		);
		expect(watch.need({ ...facts, aheadMs: 0 }, 0)).toBeNull();
	});

	it("measures the network before any film", async () => {
		let now = 1000;
		const arriving = (blocks: number, ms: () => number) => {
			let left = blocks;
			return new ReadableStream<Uint8Array>({
				pull(controller) {
					if (left-- <= 0) {
						controller.close();
						return;
					}
					now += ms();
					controller.enqueue(new Uint8Array(100_000));
				},
			});
		};
		// 100 kB every 25 ms is 32 Mbps, after a start four times slower.
		let slow = 5;
		const steady = await measureDownload(
			arriving(1000, () => (slow-- > 0 ? 100 : 25)),
			() => now,
		);
		expect(steady).toBeCloseTo(32, 0);
		// So fast that all of it arrived before the connection was at speed.
		const whole = await measureDownload(
			arriving(100, () => 2),
			() => now,
		);
		expect(whole).toBeCloseTo(400, -1);
		expect(await measureDownload(arriving(0, () => 1))).toBe(0);
	});

	it("leaves its speed for the next search", () => {
		const kept: number[] = [];
		const { loaded, stoppedAt } = createSpeedometer(0, (mbps) =>
			kept.push(mbps),
		);
		for (const seconds of [5, 5.2, 9, 5.1, 4.9]) {
			loaded(21e6, seconds); // one of them was held back
		}
		expect(kept.at(-1)).toBeGreaterThan(32);
		expect(kept.at(-1)).toBeLessThan(35);

		stoppedAt(20);
		expect(kept.at(-1)).toBe(20);

		// A light film hardly shows what a network can do.
		const light: number[] = [];
		const brief = createSpeedometer(0, (mbps) => light.push(mbps));
		const better = createSpeedometer(20, (mbps) => light.push(mbps));
		for (let i = 0; i < 5; i++) {
			brief.loaded(1.5e6, 0.3);
		}
		expect(light).toEqual([]);
		for (let i = 0; i < 5; i++) {
			better.loaded(1.5e6, 0.3);
		}
		expect(light).toEqual([40]);
		expect(readSpeed("28.4")).toBe("28.4");
		expect(readSpeed("28.4\r\nx: y")).toBeNull();
		expect(readSpeed(undefined)).toBeNull();
	});

	it("speaks only to a play of StreamMux", () => {
		expect(
			addressOf("https://a.example/mux/x1/playlist.m3u8?r=1", "ping", {
				s: "y",
			}),
		).toBe("https://a.example/mux/x1/ping?r=1&s=y");
		expect(addressOf("https://a.example/tv/x1/index.m3u8", "ping")).toBeNull();
		expect(addressOf("blob:x", "ping")).toBeNull();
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
