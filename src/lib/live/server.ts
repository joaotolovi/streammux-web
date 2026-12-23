import { gzipSync } from "node:zlib";
import { getRegistry } from "#lib/addons/server.js";
import { pinnedFetch } from "#lib/server/safe-fetch.js";
import { streamSearch } from "#lib/streammux/server.js";
import { getRequestEvent } from "$app/server";

const TIMEOUT_MS = 20_000;

/** Asks StreamMux for the account's channels (or timetable) and hands it on. */
export async function liveAnswer(path: string): Promise<Response> {
	const event = getRequestEvent();
	const { registry } = await getRegistry();
	const asking = streamSearch(event, event.locals.session?.accountKey ?? "");
	const addon = registry.addons.find(
		(entry) => entry.enabled && asking.serves(entry.baseUrl),
	);
	if (!addon) {
		return Response.json({ playable: false, folders: [], channels: [] });
	}
	const answer = await pinnedFetch(`${addon.baseUrl}/${path}`, {
		headers: asking.headers,
		signal: AbortSignal.timeout(TIMEOUT_MS),
	});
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
