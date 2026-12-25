import type Hls from "hls.js";
import { createRetries, type Step, type Trouble } from "./retries.ts";
import { browserSpeedometer } from "./speed.ts";

// Keeps a film of StreamMux playing, as the TV app does. A link is one source
// from its first to its last second; only the player sees how fast the film
// really arrives, so it is the one that asks for a lighter source, or another
// one, while the film goes on, and passes to it at the same second. An error is
// tried again, elsewhere if need be, before it is shown.

/** What StreamMux knows of a play's source and the browser cannot see. */
export interface Facts {
	/** Weight of the picture. */
	mbps: number;
	/** Film ready there beyond what the player asked for. */
	aheadMs: number;
	/** How fast the source comes: 1 is as fast as it plays, 0 unknown. */
	speed: number;
	/** Why the source is gone for good. */
	lost?: string;
}

export interface Need {
	why: "slow" | "source" | "format";
	maxMbps: number;
	/** The film does not go on where it is. */
	gone?: boolean;
}

/** ".../mux/ID/playlist.m3u8?k" becomes ".../mux/ID/ping?k"; null for a link that is not a play of StreamMux. */
export function addressOf(
	link: string,
	what: string,
	params: Record<string, string> = {},
): string | null {
	if (!URL.canParse(link)) {
		return null;
	}
	const url = new URL(link);
	const path = url.pathname.replace(
		/(\/mux\/[^/]+\/)playlist\.m3u8$/,
		`$1${what}`,
	);
	if (path === url.pathname) {
		return null;
	}
	url.pathname = path;
	for (const [name, value] of Object.entries(params)) {
		url.searchParams.set(name, value);
	}
	return url.href;
}

const KEEPS_UP = 0.95;
/** Another source takes its time to open: asked for while this much is left. */
const AHEAD_S = 40;
const SURE_S = 8;
const STOPPED_S = 4;
/** Short stops that keep coming back are trouble too. */
const STOPS = 3;
const STOPS_WITHIN_MS = 120_000;
/** A start or a jump waits for a new place of the file: no trouble yet. */
const AFTER_JUMP_S = 15;
const TOO_LONG_S = 25;
const READY_MS = 8000;
/** Room for the parts of a film that weigh more than the rest. */
const MARGIN = 0.8;

/** Counts the times the picture stood still, however briefly. */
export function createStops() {
	let stops: number[] = [];
	return {
		stopped(now: number, settledAt: number) {
			if (now - settledAt >= AFTER_JUMP_S * 1000) {
				stops.push(now);
			}
		},
		often(now: number): boolean {
			stops = stops.filter((at) => now - at <= STOPS_WITHIN_MS);
			return stops.length >= STOPS;
		},
		forget() {
			stops = [];
		},
	};
}

/** Judges, from the segments that arrive, whether the film is about to stop. */
export function createWatch() {
	let segments: { film: number; took: number }[] = [];

	/** Film that arrives per second; null while too little was seen. */
	function fill(): number | null {
		const took = segments.reduce((sum, s) => sum + s.took, 0);
		return took >= SURE_S
			? segments.reduce((sum, s) => sum + s.film, 0) / took
			: null;
	}

	return {
		fill,
		loaded(film: number, took: number) {
			segments = [...segments.slice(-3), { film, took }];
		},
		forget() {
			segments = [];
		},
		/** Seconds: `held` of film left to show, `waited` with a still picture, `settled` since a start or a jump. */
		worried(held: number, waited: number, settled: number): boolean {
			if (waited > 0) {
				return waited >= (settled < 20 ? AFTER_JUMP_S : STOPPED_S);
			}
			const filling = fill();
			return (
				filling !== null && filling < KEEPS_UP && held / (1 - filling) < AHEAD_S
			);
		},
		/** What would keep the film going; null while neither the network nor the source is to blame. */
		need(facts: Facts, waited: number): Need | null {
			if (facts.lost) {
				return { why: "source", maxMbps: 0, gone: true };
			}
			if (facts.aheadMs >= READY_MS) {
				// The film is ready there and does not get here.
				const carries = facts.mbps * (fill() ?? 0) * MARGIN;
				return { why: "slow", maxMbps: Math.floor(carries) };
			}
			if ((facts.speed > 0 && facts.speed < 1) || waited >= TOO_LONG_S) {
				return { why: "source", maxMbps: 0, gone: waited >= TOO_LONG_S };
			}
			return null;
		},
	};
}

const PING_MS = 10_000;
const LOOK_MS = 1000;
const ASK_EVERY_MS = 5000;
/** A new link shows what it can before it is judged. */
const SETTLE_MS = 45_000;
const TRY_LATER_MS = 20_000;
const NOTHING_ELSE_MS = 300_000;
const MOST_CHANGES = 8;
/** Film enough that the trouble is over. */
const ENOUGH_S = 25;
const HEALTHY_MS = 20_000;
const PING_WAIT_MS = 6000;
const ANOTHER_WAIT_MS = 240_000;

/** What one opening of the player says to StreamMux, and hears. */
function createTalk(video: HTMLVideoElement, gone: AbortSignal) {
	const session = crypto.randomUUID();
	let saidAt = 0;
	let said = "";
	let aheadMs = 0;
	const now = () => (video.paused ? "paused" : "playing");

	async function post(url: string | null, waitMs: number, stop = gone) {
		if (!url) {
			return null;
		}
		return await fetch(url, {
			method: "POST",
			signal: AbortSignal.any([gone, stop, AbortSignal.timeout(waitMs)]),
		}).catch(() => null);
	}

	return {
		/** StreamMux has to hear again how the film goes. */
		due: () => performance.now() - saidAt >= PING_MS || said !== now(),
		/** The film waits at StreamMux: only this network holds it back. */
		filmWaits: () => aheadMs >= READY_MS,
		async ping(link: string): Promise<Facts | null> {
			said = now();
			saidAt = performance.now();
			const url = addressOf(link, "ping", {
				s: session,
				state: said,
				decides: "1",
			});
			const answer = await post(url, PING_WAIT_MS);
			if (answer?.status !== 200) {
				return null;
			}
			const facts = (await answer.json().catch(() => null)) as Facts | null;
			aheadMs = facts?.aheadMs ?? 0;
			return facts;
		},
		close(link: string) {
			const url = addressOf(link, "close", { s: session });
			if (url && !navigator.sendBeacon?.(url)) {
				void fetch(url, { method: "POST", keepalive: true }).catch(
					() => undefined,
				);
			}
		},
		/** Another link that plays from here on; `none` when no other source fits. */
		async another(link: string, need: Need, stop: AbortSignal) {
			const url = addressOf(link, "another", {
				s: session,
				why: need.why,
				at: String(Math.floor(video.currentTime)),
				max: String(need.maxMbps),
			});
			const answer = await post(url, ANOTHER_WAIT_MS, stop);
			const next = answer?.ok
				? ((await answer.json().catch(() => null)) as { url?: string } | null)
				: null;
			return { url: next?.url, none: answer?.status === 410 };
		},
	};
}

interface Clock {
	/** The picture stands still since then; 0 while it moves. */
	waitingSince: number;
	/** The last start or jump. */
	settledAt: number;
	started: boolean;
	stops: ReturnType<typeof createStops>;
}

function createClock(video: HTMLVideoElement, signal: AbortSignal) {
	const clock: Clock = {
		waitingSince: 0,
		settledAt: performance.now(),
		started: false,
		stops: createStops(),
	};
	const on = (event: string, then: () => void) =>
		video.addEventListener(event, then, { signal });
	on("waiting", () => {
		if (!clock.waitingSince) {
			clock.waitingSince = performance.now();
			clock.stops.stopped(clock.waitingSince, clock.settledAt);
		}
	});
	on("playing", () => {
		clock.waitingSince = 0;
		clock.started = true;
	});
	on("seeking", () => {
		clock.stops.forget();
		clock.waitingSince = 0;
		clock.settledAt = performance.now();
	});
	return clock;
}

type Talk = ReturnType<typeof createTalk>;

/** What the keeper needs from the player around it. */
export interface FilmHooks {
	/** The film goes on in another link: the picked sound has to be picked again. */
	onPassed: () => void;
	/** Searches the title again: the link it plays from now. */
	searchAgain: () => Promise<string | null>;
	/** Nothing else helped. */
	onEnd: (why: "plan" | "refused" | "stream") => void;
}

interface Film {
	hls: Hls;
	video: HTMLVideoElement;
	first: string;
	talk: Talk;
	hooks: FilmHooks;
	signal: AbortSignal;
}

/** The link the film plays from, and the ways to another one. */
function createRoute({ hls, video, first, talk, hooks, signal }: Film) {
	let link = first;

	/** Loads `next` at the second the film is at. */
	function open(next: string) {
		const { paused, currentTime } = video;
		if (currentTime > 0) {
			hls.config.startPosition = currentTime;
		}
		hls.loadSource(next);
		if (!paused) {
			void video.play().catch(() => undefined);
		}
	}

	function passTo(next: string) {
		const from = link;
		link = next;
		hooks.onPassed();
		open(next);
		if (from !== next) {
			talk.close(from);
		}
	}

	return {
		get link() {
			return link;
		},
		/** The same link again: what the browser holds of the film stays, when it can. */
		again(trouble: Trouble) {
			if (hls.levels.length === 0) {
				open(link);
			} else if (trouble === "format") {
				const { paused } = video;
				hls.recoverMediaError();
				if (!paused) {
					void video.play().catch(() => undefined);
				}
			} else {
				hls.startLoad();
			}
		},
		/** Has StreamMux prepare another link, and passes the film to it. */
		async another(need: Need, stop: AbortSignal) {
			const from = link;
			const { url, none } = await talk.another(from, need, stop);
			if (url && (signal.aborted || link !== from)) {
				talk.close(url);
			} else if (url) {
				passTo(url);
			}
			return { passed: Boolean(url), none };
		},
		/** Searches the title again and opens what it answers. */
		async anew(): Promise<boolean> {
			const from = link;
			const url = await hooks.searchAgain().catch(() => null);
			if (url && addressOf(url, "ping") && !signal.aborted && link === from) {
				passTo(url);
			}
			return Boolean(url);
		},
	};
}

type Route = ReturnType<typeof createRoute>;

/** The other link being prepared while the film goes on. */
function createChange(route: Route) {
	let running: Promise<void> | null = null;
	let stop = new AbortController();
	let need: Need | null = null;
	return {
		get busy() {
			return running !== null;
		},
		/** Settles once the change did, however it went. */
		settled: () => running ?? Promise.resolve(),
		cancel: () => stop.abort(),
		/** The network carries the film again. */
		relieve() {
			if (need?.why === "slow") {
				stop.abort();
			}
		},
		/** `after` hears for how long not to ask again. */
		start(wanted: Need, after: (quietMs: number) => void) {
			stop = new AbortController();
			need = wanted;
			running = (async () => {
				const { passed, none } = await route.another(wanted, stop.signal);
				if (passed) {
					return;
				}
				if (!none) {
					after(TRY_LATER_MS);
				} else if (!wanted.gone) {
					after(NOTHING_ELSE_MS);
				} else if (!(await route.anew())) {
					// Every known source was tried, and the title has no more now.
					after(TRY_LATER_MS);
				}
			})().finally(() => {
				running = null;
				need = null;
			});
		},
	};
}

type Change = ReturnType<typeof createChange>;

/** Waits; for a network that comes back, only until it does. */
function pause(ms: number, network: boolean, signal: AbortSignal) {
	return new Promise<void>((done) => {
		const over = new AbortController();
		const finish = () => {
			clearTimeout(timer);
			over.abort();
			done();
		};
		const timer = setTimeout(finish, ms);
		signal.addEventListener("abort", finish, { signal: over.signal });
		if (network) {
			window.addEventListener("online", finish, { signal: over.signal });
		}
	});
}

/** Tries an error again, elsewhere if need be, before it is shown. */
function createRecovery(
	route: Route,
	change: Change,
	hooks: FilmHooks,
	signal: AbortSignal,
) {
	const tries = createRetries();
	let running = false;
	let caughtAt = 0;

	async function recover(trouble: Trouble) {
		const from = route.link;
		if (trouble === "network") {
			change.cancel();
		} else {
			// Another source is already on its way: it is the cure.
			await change.settled();
		}
		const moved = () => signal.aborted || route.link !== from;
		let step = tries.next(trouble, performance.now());
		while (!moved()) {
			if (step.do === "giveUp") {
				hooks.onEnd(trouble === "refused" ? "refused" : "stream");
				return;
			}
			// biome-ignore-start lint/performance/noAwaitInLoops: one try after the other
			await pause(step.afterMs, trouble === "network", signal);
			if (moved() || (await take(step, trouble))) {
				return;
			}
			// biome-ignore-end lint/performance/noAwaitInLoops: one try after the other
			step = tries.next("gone", performance.now());
		}
	}

	/** Whether the step gave the film something to go on with. */
	async function take(step: Step, trouble: Trouble): Promise<boolean> {
		if (step.do === "other") {
			const need = { why: step.why, maxMbps: 0, gone: true };
			return (await route.another(need, signal)).passed;
		}
		if (step.do === "anew") {
			return await route.anew();
		}
		route.again(trouble);
		return true;
	}

	return {
		get running() {
			return running;
		},
		caught(trouble: Trouble) {
			caughtAt = performance.now();
			if (!running) {
				running = true;
				void recover(trouble).finally(() => (running = false));
			}
		},
		/** The film arrives and plays: old errors count no more. */
		healthy() {
			if (!running && performance.now() - caughtAt >= HEALTHY_MS) {
				tries.forget();
			}
		},
	};
}

/** Sees whether the film stopped, or will before another source could be ready. */
function createForesight(
	video: HTMLVideoElement,
	clock: Clock,
	watch: ReturnType<typeof createWatch>,
) {
	const waited = () =>
		clock.waitingSince ? (performance.now() - clock.waitingSince) / 1000 : 0;
	return {
		/** Seconds the picture stands still. */
		waited,
		near(): boolean {
			const settled = (performance.now() - clock.settledAt) / 1000;
			const held = heldSeconds(video);
			return (
				video.currentTime + held < video.duration - 2 &&
				(clock.stops.often(performance.now()) ||
					watch.worried(held, waited(), settled))
			);
		},
	};
}

/** Settles once what already arrived of the film was shown. */
async function shownToItsEnd(
	video: HTMLVideoElement,
	clock: Clock,
	signal: AbortSignal,
) {
	while (clock.started && heldSeconds(video) > 1 && !signal.aborted) {
		// biome-ignore lint/performance/noAwaitInLoops: looks now and then
		await pause(LOOK_MS / 2, false, signal);
	}
}

/** Does `what` every `ms`, never twice at the same time. */
function every(ms: number, what: () => Promise<void>, signal: AbortSignal) {
	let busy = false;
	const timer = setInterval(() => {
		if (!busy) {
			busy = true;
			void what().finally(() => (busy = false));
		}
	}, ms);
	signal.addEventListener("abort", () => clearInterval(timer));
}

interface FilmKeeper {
	/** A segment arrived: seconds of film, its bytes, and seconds from asking for it and from its first byte. */
	loaded: (film: number, bytes: number, took: number, arrived: number) => void;
	/** Takes a fatal error over; false when the film is not StreamMux's. */
	caught: (error: Trouble | "plan") => boolean;
	stop: () => void;
}

const NOT_OURS: FilmKeeper = {
	loaded: () => undefined,
	caught: () => false,
	stop: () => undefined,
};

/** Follows the film `hls` plays from `first`. */
export function keepPlaying(
	hls: Hls,
	video: HTMLVideoElement,
	first: string,
	player: FilmHooks,
): FilmKeeper {
	if (!addressOf(first, "ping")) {
		return NOT_OURS;
	}
	const ended = new AbortController();
	const { signal } = ended;
	const watch = createWatch();
	const speed = browserSpeedometer();
	const talk = createTalk(video, signal);
	const clock = createClock(video, signal);
	let over = false;
	let changes = 0;
	let quietUntil = 0;

	const hooks: FilmHooks = {
		...player,
		onPassed() {
			changes += 1;
			watch.forget();
			clock.stops.forget();
			clock.waitingSince = 0;
			clock.settledAt = performance.now();
			quietUntil = clock.settledAt + SETTLE_MS;
			player.onPassed();
		},
		onEnd(why) {
			over = true;
			void shownToItsEnd(video, clock, signal).then(() => {
				if (!signal.aborted) {
					player.onEnd(why);
				}
			});
		},
	};
	const route = createRoute({ hls, video, first, talk, hooks, signal });
	const change = createChange(route);
	const recovery = createRecovery(route, change, hooks, signal);
	const trouble = createForesight(video, clock, watch);

	async function look() {
		if (over || !clock.started) {
			return; // until it starts StreamMux itself looks for what plays
		}
		const { link } = route;
		const facts = talk.due() ? await talk.ping(link) : null;
		if (change.busy) {
			// It came back by itself: the film stays where it is.
			if (heldSeconds(video) >= ENOUGH_S && !trouble.near()) {
				change.relieve();
			}
		} else if (mayChange() && (facts?.lost || trouble.near())) {
			await seek(link, facts);
		}
	}

	async function seek(link: string, heard: Facts | null) {
		quietUntil = performance.now() + ASK_EVERY_MS;
		const facts = heard ?? (await talk.ping(link));
		if (facts && route.link === link && !recovery.running) {
			act(watch.need(facts, trouble.waited()));
		}
	}

	function mayChange(): boolean {
		const still = video.paused || video.seeking || recovery.running;
		return !still && performance.now() >= quietUntil && changes < MOST_CHANGES;
	}

	function act(need: Need | null) {
		if (!need) {
			return;
		}
		if (need.why === "slow") {
			speed.stoppedAt(need.maxMbps / MARGIN);
		}
		change.start(need, (quietMs) => {
			quietUntil = performance.now() + quietMs;
		});
	}

	every(LOOK_MS, look, signal);
	window.addEventListener("pagehide", () => talk.close(route.link), { signal });

	return {
		loaded(film, bytes, took, arrived) {
			watch.loaded(film, took);
			if (talk.filmWaits()) {
				speed.loaded(bytes, arrived);
			}
			if (clock.started && !clock.waitingSince) {
				recovery.healthy();
			}
		},
		caught(error) {
			if (error === "plan") {
				change.cancel();
				hooks.onEnd("plan");
			} else if (!over) {
				recovery.caught(error);
			}
			return true;
		},
		stop() {
			ended.abort();
			talk.close(route.link);
		},
	};
}

function heldSeconds(video: HTMLVideoElement): number {
	const { buffered, currentTime } = video;
	for (let i = 0; i < buffered.length; i++) {
		if (
			buffered.start(i) <= currentTime + 0.3 &&
			buffered.end(i) > currentTime
		) {
			return buffered.end(i) - currentTime;
		}
	}
	return 0;
}
