import { gzipSync } from "node:zlib";
import { getRegistry } from "#lib/addons/server.js";
import { pinnedFetch } from "#lib/server/safe-fetch.js";
import { streamSearch } from "#lib/streammux/server.js";
import { getRequestEvent } from "$app/server";

const TIMEOUT_MS = 20_000;

/** Asks the account's StreamMux; null when the account has none. */
export async function askStreamMux(
	path: string,
	method = "GET",
): Promise<Response | null> {
	const event = getRequestEvent();
	const { registry } = await getRegistry();
	const asking = streamSearch(event, event.locals.session?.accountKey ?? "");
	const addon = registry.addons.find(
		(entry) => entry.enabled && asking.serves(entry.baseUrl),
	);
	if (!addon) {
		return null;
	}
	return await pinnedFetch(`${addon.baseUrl}/${path}`, {
		method,
		headers: asking.headers,
		signal: AbortSignal.timeout(TIMEOUT_MS),
	});
}

/** Hands on the account's channels, or their timetable. */
export async function liveAnswer(path: string): Promise<Response> {
	const answer = await askStreamMux(path);
	if (!answer) {
		return Response.json({ playable: false, folders: [], channels: [] });
	}
	if (!answer.ok) {
		return new Response(null, { status: 502 });
	}
	return new Response(gzipSync(await answer.text(), { level: 4 }), {
		headers: {
			"content-type": "application/json",
			"content-encoding": "gzip",
			"cache-control": "private, no-store",
			vary: "accept-encoding",
		},
	});
}
