import type { LiveLineup, LiveShow } from "./lineup.ts";

const REFRESH_MS = 5 * 60_000;
const RECENT = 12;
/** StreamMux answers this many channels' timetables at once. */
const GUIDE_BATCH = 60;
const GUIDE_AHEAD = 12 * 3600;

const seconds = () => Math.floor(Date.now() / 1000);

async function ask<T>(path: string): Promise<T | null> {
	try {
		const answer = await fetch(path);
		return answer.ok ? ((await answer.json()) as T) : null;
	} catch {
		return null;
	}
}

/** The channels stay here between visits, so the page opens filled in. */
class LiveTv {
	lineup = $state.raw<LiveLineup | null>(null);
	failed = $state(false);
	guide = $state.raw<Record<string, LiveShow[]>>({});
	favorites = $state.raw<number[]>([]);
	recent = $state.raw<number[]>([]);
	#owner = "";
	#askedAt = 0;
	readonly #guideAsked = new Map<number, number>();

	attach(owner: string): void {
		if (owner === this.#owner) {
			return;
		}
		this.#owner = owner;
		this.#askedAt = 0;
		this.#guideAsked.clear();
		this.lineup = null;
		this.guide = {};
		this.favorites = this.#kept("favorites");
		this.recent = this.#kept("recent");
	}

	async refresh(): Promise<void> {
		if (Date.now() - this.#askedAt < REFRESH_MS) {
			return;
		}
		const owner = this.#owner;
		this.#askedAt = Date.now();
		this.failed = false;
		const fresh = await ask<LiveLineup>("/live/lineup.json");
		if (owner !== this.#owner) {
			return;
		}
		if (fresh) {
			this.lineup = fresh;
		} else {
			this.#askedAt = 0;
			this.failed = true;
		}
	}

	/** The timetable of the channels on screen, each asked once an hour. */
	async loadGuide(ids: number[]): Promise<void> {
		const from = seconds() - 1800;
		const missing = ids
			.filter((id) => (this.#guideAsked.get(id) ?? 0) < from - 1800)
			.slice(0, GUIDE_BATCH);
		if (missing.length === 0) {
			return;
		}
		const owner = this.#owner;
		for (const id of missing) {
			this.#guideAsked.set(id, seconds());
		}
		const answer = await ask<{ shows: Record<string, LiveShow[] | null> }>(
			`/live/guide.json?ids=${missing.join(",")}&from=${from}&to=${from + GUIDE_AHEAD}`,
		);
		if (owner !== this.#owner) {
			return;
		}
		if (!answer?.shows) {
			for (const id of missing) {
				this.#guideAsked.delete(id);
			}
			return;
		}
		const next = { ...this.guide };
		for (const [id, shows] of Object.entries(answer.shows)) {
			next[id] = shows ?? [];
		}
		this.guide = next;
	}

	toggleFavorite(id: number): void {
		this.favorites = this.favorites.includes(id)
			? this.favorites.filter((entry) => entry !== id)
			: [...this.favorites, id];
		this.#keep("favorites", this.favorites);
	}

	watched(id: number): void {
		this.recent = [id, ...this.recent.filter((entry) => entry !== id)].slice(
			0,
			RECENT,
		);
		this.#keep("recent", this.recent);
	}

	#kept(name: string): number[] {
		try {
			const ids: unknown = JSON.parse(
				localStorage.getItem(`smx_live_${name}:${this.#owner}`) ?? "[]",
			);
			return Array.isArray(ids) ? ids.filter(Number.isInteger) : [];
		} catch {
			return [];
		}
	}

	#keep(name: string, ids: number[]): void {
		try {
			localStorage.setItem(
				`smx_live_${name}:${this.#owner}`,
				JSON.stringify(ids),
			);
		} catch {
			// A browser that keeps nothing still plays.
		}
	}
}

export const live = new LiveTv();
