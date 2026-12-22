// StreamMux's own additions to this fork live in this folder, so merging the
// upstream project stays a matter of the few lines that call them.

const SITE = "https://streammux.stream";

export const SIGN_UP_URL = `${SITE}/signup`;
export const PLAN_URL = `${SITE}/dashboard?section=account`;
/** Its page sends each device to its own app. */
export const APPS_URL = `${SITE}/app`;
/** The code of this fork, offered to whoever uses it (AGPL). */
export const SOURCE_URL = "https://github.com/joaotolovi/streammux-web";
