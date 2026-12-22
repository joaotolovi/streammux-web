/**
 * What this browser can play, told to StreamMux with every search so it never
 * sends anything else. StreamMux takes what is not claimed as not playable, so
 * a doubt here costs picture quality, never a black screen.
 *
 * Shared by the browser, which measures and keeps it in a cookie, and by the
 * server, which reads it back: streams are searched from there.
 */
export interface Abilities {
	hevc: boolean;
	av1: boolean;
	/** The screen shows it and a codec that carries it decodes smoothly. */
	"4k": boolean;
	hdr: boolean;
	/**
	 * Always false: the browsers that decode Dolby Vision do so only in their
	 * own players, and its HDR10 layer plays everywhere HDR does.
	 */
	dv: false;
}

export interface BrowserCard {
	id: string;
	name: string;
	plays: string;
}

export const BROWSER_COOKIE = "smx_browser";

const ID = /^[0-9a-f-]{8,64}$/;
const NAME = /^[\w .()-]{1,60}$/;
const PLAYS = /^[0-9a-z]+=[01](,[0-9a-z]+=[01])*$/;

/** `hevc=1,av1=0,…`, the way StreamMux's apps say it. */
export function playsHeader(abilities: Abilities): string {
	return Object.entries(abilities)
		.map(([code, able]) => `${code}=${able ? 1 : 0}`)
		.join(",");
}

export function writeCard(card: BrowserCard): string {
	return encodeURIComponent([card.id, card.plays, card.name].join("|"));
}

/** Null for a cookie this app did not write: its parts end up in headers. */
export function readCard(value: string | undefined): BrowserCard | null {
	if (!value) {
		return null;
	}
	let text = value;
	try {
		text = decodeURIComponent(value);
	} catch {
		return null;
	}
	const [id = "", plays = "", name = ""] = text.split("|");
	return ID.test(id) && PLAYS.test(plays) && NAME.test(name)
		? { id, plays, name }
		: null;
}

const BROWSERS: [RegExp, string][] = [
	[/\bEdgA?\/|\bEdgiOS\//, "Edge"],
	[/\bOPR\/|\bOPiOS\//, "Opera"],
	[/\bSamsungBrowser\//, "Samsung Internet"],
	[/\bFirefox\/|\bFxiOS\//, "Firefox"],
	[/\bChrome\/|\bCriOS\//, "Chrome"],
	[/\bSafari\//, "Safari"],
];
const SYSTEMS: [RegExp, string][] = [
	[/iPhone/, "iPhone"],
	[/iPad/, "iPad"],
	[/Android/, "Android"],
	[/CrOS/, "ChromeOS"],
	[/Windows/, "Windows"],
	[/Macintosh/, "Mac"],
	[/Linux/, "Linux"],
];

/** "Chrome (Windows)": how the browser is listed among the account's devices. */
export function browserName(userAgent: string): string {
	const find = (table: [RegExp, string][]) =>
		table.find(([pattern]) => pattern.test(userAgent))?.[1];
	const browser = find(BROWSERS) ?? "Web";
	const system = find(SYSTEMS);
	return system ? `${browser} (${system})` : browser;
}
