import { requireProfile } from "#lib/addons/server.js";
import { channelLogo } from "#lib/live/logo.js";
import type { RequestHandler } from "./$types";

export const GET: RequestHandler = ({ url }) => {
	requireProfile();
	return channelLogo(url.searchParams.get("u") ?? "");
};
