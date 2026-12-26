/**
 * StreamMux's own way to open a title's page: one connection that brings a
 * piece of the film to show behind it and, later, the answer of the search.
 * The page's search takes that answer instead of asking again.
 */
const searches = new Map<string, Promise<unknown>>();

export const openAddress = (streams: string, at: number): string | null => {
	const url = new URL(streams);
	const spot = url.pathname.lastIndexOf("/stream/");
	if (spot < 0) {
		return null;
	}
	url.pathname = `${url.pathname.slice(0, spot)}/open/${url.pathname.slice(spot + 8)}`;
	url.search = "";
	url.searchParams.set("preview", "1");
	if (at > 0) {
		url.searchParams.set("at", String(Math.floor(at)));
	}
	return url.href;
};

/** The answer an open page is waiting for, or null when none is or it failed. */
export function heldSearch(key: string): Promise<unknown> | null {
	return searches.get(key)?.catch(() => null) ?? null;
}

/** Hears the events of `body` one by one until it ends. */
export async function readEvents(
	body: ReadableStream<Uint8Array>,
	heard: (event: string, data: string) => void,
) {
	const reader = body.getReader();
	const decoder = new TextDecoder();
	let rest = "";
	for (;;) {
		// biome-ignore lint/performance/noAwaitInLoops: a stream is read piece by piece
		const { done, value } = await reader.read();
		if (done) {
			return;
		}
		rest += decoder.decode(value, { stream: true });
		const blocks = rest.split("\n\n");
		rest = blocks.pop() ?? "";
		for (const block of blocks) {
			const field = (name: string) =>
				block
					.split("\n")
					.find((line) => line.startsWith(`${name}: `))
					?.slice(name.length + 2);
			const data = field("data");
			if (data !== undefined) {
				heard(field("event") ?? "message", data);
			}
		}
	}
}

/**
 * Opens the page of a title and hears it until `signal` ends. `ask` makes the
 * request; `key` names the search, which others may then wait for.
 */
export function openTitle(options: {
	key: string;
	ask: () => Promise<Response>;
	onPreview: (data: string) => void;
}): Promise<void> {
	const answer = Promise.withResolvers<unknown>();
	answer.promise.catch(() => undefined);
	searches.set(options.key, answer.promise);
	const forget = () => {
		if (searches.get(options.key) === answer.promise) {
			searches.delete(options.key);
		}
	};
	return (async () => {
		const response = await options.ask();
		if (!(response.ok && response.body)) {
			throw new Error(`open answered ${response.status}`);
		}
		await readEvents(response.body, (event, data) => {
			if (event === "preview") {
				options.onPreview(data);
			} else if (event === "streams") {
				answer.resolve(JSON.parse(data));
				// Its links are for this visit; a later search asks again.
				setTimeout(forget, 5000);
			} else if (event === "error") {
				answer.reject(new Error(data));
			}
		});
	})().finally(() => {
		answer.reject(new Error("the page closed"));
		setTimeout(forget, 5000);
	});
}
