import { SIGN_UP_URL } from "./site.ts";

// StreamMux finds, converts and delivers the video, so the parts of the
// original app that do it by hand have no place here: addons, integrations,
// downloads, watch parties and the backend it can run itself.
const CLOSED =
	/^\/(addons|downloads|party|settings\/(addons|integrations|sync)|api\/(downloads|nuvio|party)|auth\/(forgot-password|reset-password|confirm-email))(\/|$)/;

/** Where a visitor of a page this app does not offer goes instead. */
export function closedRoute(pathname: string): string | null {
	if (/^\/auth\/sign-up\/?$/.test(pathname)) {
		return SIGN_UP_URL;
	}
	return CLOSED.test(pathname) ? "/" : null;
}
