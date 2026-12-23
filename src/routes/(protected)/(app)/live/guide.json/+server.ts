import { liveAnswer } from "#lib/live/server.js";
import type { RequestHandler } from "./$types";

export const GET: RequestHandler = ({ url }) => {
	const query = new URLSearchParams();
	for (const name of ["ids", "from", "to"]) {
		query.set(name, (url.searchParams.get(name) ?? "").replace(/[^\d,]/g, ""));
	}
	return liveAnswer(`tv/guide.json?${query}`);
};
