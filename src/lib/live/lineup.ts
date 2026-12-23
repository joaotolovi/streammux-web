/** StreamMux's answer for the TV page: every channel of the account, in order. */
export interface LiveLineup {
	/** False while the account has no active plan. */
	playable: boolean;
	folders: string[];
	/** A channel's link, with "{id}" for its id. */
	play?: string;
	channels: LiveChannel[];
}

export interface LiveChannel {
	id: number;
	name: string;
	logo?: string;
	folder: number;
	quality?: string;
	shows?: LiveShow[];
}

/** Times are Unix seconds. */
export interface LiveShow {
	start: number;
	stop: number;
	title: string;
	desc?: string;
}

/** What the page lists: a folder by its place, or one of the viewer's own. */
export type LiveSection = "favorites" | "recent" | number;

export function channelLink(
	lineup: LiveLineup,
	channel: LiveChannel,
): string | null {
	return lineup.playable && lineup.play
		? lineup.play.replace("{id}", String(channel.id))
		: null;
}

export function showAt(
	shows: LiveShow[] | undefined,
	at: number,
): LiveShow | undefined {
	return shows?.find((show) => at >= show.start && at < show.stop);
}

/** How much of a show is over, from 0 to 1. */
export function progress(show: LiveShow, at: number): number {
	const length = show.stop - show.start;
	return length <= 0 ? 0 : Math.min(1, Math.max(0, (at - show.start) / length));
}

/** The channel `step` places away in a list that goes around. */
export function neighbour(
	channels: LiveChannel[],
	id: number,
	step: number,
): LiveChannel | undefined {
	const at = channels.findIndex((channel) => channel.id === id);
	return channels.at((at + step + channels.length) % channels.length);
}

function plain(text: string): string {
	return text
		.normalize("NFD")
		.replace(/\p{Diacritic}/gu, "")
		.toLowerCase();
}

/** Channels by name first, then the ones showing it now. */
export function searchChannels(
	lineup: LiveLineup,
	search: string,
	at: number,
): LiveChannel[] {
	const words = plain(search).split(/\s+/).filter(Boolean);
	if (words.length === 0) {
		return [];
	}
	const has = (text: string) => {
		const name = plain(text);
		return words.every((word) => name.includes(word));
	};
	const named = lineup.channels.filter((channel) => has(channel.name));
	const taken = new Set(named);
	return [
		...named,
		...lineup.channels.filter(
			(channel) =>
				!taken.has(channel) && has(showAt(channel.shows, at)?.title ?? ""),
		),
	];
}

export function channelsOf(
	lineup: LiveLineup,
	section: LiveSection,
	favorites: number[],
	recent: number[],
): LiveChannel[] {
	if (typeof section === "number") {
		return lineup.channels.filter((channel) => channel.folder === section);
	}
	const byId = new Map(lineup.channels.map((channel) => [channel.id, channel]));
	return (section === "favorites" ? favorites : recent).flatMap(
		(id) => byId.get(id) ?? [],
	);
}

export interface GuideCell {
	show: LiveShow | null;
	/** Percent of the window. */
	left: number;
	width: number;
}

/** A channel's shows inside a window, with the gaps filled in. */
export function guideCells(
	shows: LiveShow[],
	from: number,
	to: number,
): GuideCell[] {
	const cells: GuideCell[] = [];
	const add = (show: LiveShow | null, start: number, stop: number) =>
		cells.push({
			show,
			left: ((start - from) / (to - from)) * 100,
			width: ((stop - start) / (to - from)) * 100,
		});
	let at = from;
	for (const show of shows) {
		const start = Math.max(show.start, at);
		const stop = Math.min(show.stop, to);
		if (stop <= start) {
			continue;
		}
		if (start > at) {
			add(null, at, start);
		}
		add(show, start, stop);
		at = stop;
	}
	if (at < to) {
		add(null, at, to);
	}
	return cells;
}
