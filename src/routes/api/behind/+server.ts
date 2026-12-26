import { error } from "@sveltejs/kit";
import { getAddonClient } from "#lib/addons/server.js";
import { m } from "#lib/i18n/index.js";
import { pinnedFetch } from "#lib/server/safe-fetch.js";
import { streamSearch } from "#lib/streammux/server.js";
import { openAddress, openTitle } from "#lib/streammux/title/open.js";
import type { RequestHandler } from "./$types";

const PING_MS = 25_000;

/** A piece of the film to show behind its page, as server-sent events, while the page is open. */
export const GET: RequestHandler = async (event) => {
	const { locals, request, url } = event;
	const account = locals.session?.accountKey;
	if (account === undefined || locals.profileId == null) {
		error(401, m.error_no_active_profile());
	}
	const type = url.searchParams.get("type") ?? "";
	const id = url.searchParams.get("id") ?? "";
	const search = streamSearch(event, account);
	const { client } = await getAddonClient();
	const streams = client.streamUrls(type, id).find(search.serves);
	const address =
		streams && openAddress(streams, Number(url.searchParams.get("at")) || 0);
	if (!(streams && address)) {
		error(404, m.error_not_found());
	}

	const over = new AbortController();
	request.signal.addEventListener("abort", () => over.abort());
	const encoder = new TextEncoder();
	let ping: ReturnType<typeof setInterval> | undefined;
	const body = new ReadableStream<Uint8Array>({
		start(controller) {
			const send = (text: string) => {
				try {
					controller.enqueue(encoder.encode(text));
				} catch {
					over.abort();
				}
			};
			send(": \n\n");
			ping = setInterval(() => send(": \n\n"), PING_MS);
			void openTitle({
				key: search.keyOf(streams),
				ask: () =>
					pinnedFetch(address, {
						headers: { ...search.headers, accept: "text/event-stream" },
						signal: over.signal,
					}),
				onPreview: (data) => send(`event: preview\ndata: ${data}\n\n`),
			})
				.catch(() => undefined)
				.finally(() => {
					clearInterval(ping);
					try {
						// The browser would open it again when it just ends.
						send("event: end\ndata: {}\n\n");
						controller.close();
					} catch {
						// already closed
					}
				});
		},
		cancel() {
			clearInterval(ping);
			over.abort();
		},
	});
	return new Response(body, {
		headers: {
			"content-type": "text/event-stream",
			"cache-control": "no-store",
			"x-accel-buffering": "no",
		},
	});
};
