import { pinnedFetch, safeFetch } from "#lib/server/safe-fetch.js";

const TIMEOUT_MS = 8000;
const MAX_BYTES = 1_000_000;
const WEEK = 7 * 24 * 3600;

/** The picture's own first bytes say what it is: only plain bitmaps pass. */
export function bitmapType(bytes: Uint8Array): string | null {
	const head = String.fromCharCode(...bytes.subarray(0, 12));
	if (head.startsWith("\x89PNG")) {
		return "image/png";
	}
	if (head.startsWith("\xff\xd8\xff")) {
		return "image/jpeg";
	}
	if (head.startsWith("GIF8")) {
		return "image/gif";
	}
	return head.startsWith("RIFF") && head.endsWith("WEBP") ? "image/webp" : null;
}

/** A logo from an address without https, which a secure page may not load. */
export async function channelLogo(
	address: string,
	fetchImpl: typeof fetch = pinnedFetch,
): Promise<Response> {
	const none = () =>
		new Response(null, {
			status: 404,
			headers: { "cache-control": "private, max-age=3600" },
		});
	if (!address.startsWith("http://")) {
		return none();
	}
	try {
		const answer = await safeFetch(
			address,
			fetchImpl,
			{ signal: AbortSignal.timeout(TIMEOUT_MS) },
			{ allowHttp: true },
		);
		if (!(answer.ok && answer.body)) {
			return none();
		}
		const parts: Uint8Array[] = [];
		let size = 0;
		for await (const part of answer.body as unknown as AsyncIterable<Uint8Array>) {
			size += part.byteLength;
			if (size > MAX_BYTES) {
				return none();
			}
			parts.push(part);
		}
		const picture = Buffer.concat(parts);
		const type = bitmapType(picture);
		return type
			? new Response(picture, {
					headers: {
						"content-type": type,
						"cache-control": `private, max-age=${WEEK}, immutable`,
					},
				})
			: none();
	} catch {
		return none();
	}
}
