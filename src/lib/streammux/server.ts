import { createHash } from "node:crypto";
import type { RequestEvent } from "@sveltejs/kit";
import { getVersion } from "#lib/core/version.js";
import type { NuvioBackend } from "#lib/nuvio/backend.js";
import { BROWSER_COOKIE, browserName, readCard } from "./abilities.ts";
import { STREAMMUX_ORIGIN, STREAMMUX_URL } from "./origin.ts";
import { readSpeed, SPEED_COOKIE } from "./speed.ts";
import { heldSearch } from "./title/open.ts";

/** The one place accounts of this app live. */
export const STREAMMUX: NuvioBackend = {
	url: STREAMMUX_URL,
	publishableKey: "streammux-web",
	trusted: true,
};

/** How a stream search differs from any other addon request. */
export interface StreamSearch {
	serves: (url: string) => boolean;
	headers: Record<string, string>;
	timeoutMs: number;
	/** Names a search of this browser. */
	keyOf: (url: string) => string;
	/** The answer an open page already waits for. */
	held: (url: string, fresh?: boolean) => Promise<unknown> | null;
}

// StreamMux may answer only once it knows a source good enough to play.
const SEARCH_TIMEOUT_MS = 90_000;

/**
 * Tells StreamMux which browser is asking and what it plays. Only StreamMux
 * hears it: `serves` keeps the headers from any other address.
 */
export function streamSearch(
	event: Pick<RequestEvent, "cookies" | "request">,
	accountKey: string,
): StreamSearch {
	const agent = event.request.headers.get("user-agent") ?? "";
	const card = readCard(event.cookies.get(BROWSER_COOKIE)) ?? {
		// Not measured (yet): a stable id, and nothing claimed.
		id: createHash("sha256")
			.update(`${accountKey}\n${agent}`)
			.digest("hex")
			.slice(0, 32),
		plays: "hevc=0,av1=0,4k=0,hdr=0,dv=0",
		name: browserName(agent),
	};
	const speed = readSpeed(event.cookies.get(SPEED_COOKIE));
	const keyOf = (url: string) => `${card.id} ${url}`;
	return {
		serves: (url) =>
			URL.canParse(url) && new URL(url).origin === STREAMMUX_ORIGIN,
		headers: {
			"user-agent": `StreamMuxWeb/${getVersion()} (${agent})`,
			"x-streammux-device": card.id,
			"x-streammux-device-name": card.name,
			"x-streammux-plays": card.plays,
			...(speed && { "x-streammux-speed": speed }),
		},
		timeoutMs: SEARCH_TIMEOUT_MS,
		keyOf,
		held: (url, fresh) => (fresh ? null : heldSearch(keyOf(url))),
	};
}
