import { askStreamMux } from "#lib/live/server.js";
import type { RequestHandler } from "./$types";

/** One short download from StreamMux, for this browser to measure itself with. */
export const POST: RequestHandler = async () => {
	const answer = await askStreamMux("speed-test", "POST");
	if (!answer?.ok) {
		return new Response(null, { status: 503 });
	}
	return Response.json(await answer.json(), {
		headers: { "cache-control": "no-store" },
	});
};
