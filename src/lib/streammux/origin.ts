import process from "node:process";

/** The StreamMux server that accounts, addons and streams come from. */
export const STREAMMUX_URL = (
	process.env.STREAMMUX_URL?.trim() || "https://mystreamux.joaotolovi.com"
).replace(/\/+$/, "");

export const STREAMMUX_ORIGIN = new URL(STREAMMUX_URL).origin;
