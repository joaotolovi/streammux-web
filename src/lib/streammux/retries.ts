import type { ErrorData } from "hls.js";

// What to do after an error, before anybody hears of it: the TV app's rules.

/**
 * `network`: nothing answered. `server`: StreamMux answered that it cannot.
 * `gone`: the link is no longer known. `format`: the browser did not play what
 * came. `refused`: no source of the title started.
 */
export type Trouble = "network" | "server" | "gone" | "format" | "refused";

export type Step =
	/** The same link, at the same second. */
	| { do: "again"; afterMs: number }
	/** Another link from the one that failed. */
	| { do: "other"; why: "source" | "format"; afterMs: number }
	/** The title is searched again. */
	| { do: "anew"; afterMs: number }
	| { do: "giveUp"; afterMs: number };

const again = (afterMs: number): Step => ({ do: "again", afterMs });
const anew = (afterMs: number): Step => ({ do: "anew", afterMs });
const other = (why: "source" | "format"): Step => ({
	do: "other",
	why,
	afterMs: 0,
});
const GIVE_UP: Step = { do: "giveUp", afterMs: 0 };

const STEPS: Record<Exclude<Trouble, "network">, Step[]> = {
	server: [again(2000), again(5000), other("source"), anew(2000), anew(15_000)],
	gone: [again(500), anew(1000), anew(10_000), anew(30_000)],
	format: [again(500), other("format"), other("format")],
	refused: [anew(2000), anew(15_000)],
};
/** A router that restarts, a server that changes its version. */
const NETWORK_MS = 180_000;

export function createRetries() {
	let since = 0;
	let seen: Partial<Record<Trouble, number>> = {};
	return {
		/** The film plays: what went wrong before counts no more. */
		forget() {
			since = 0;
			seen = {};
		},
		next(trouble: Trouble, now: number): Step {
			since ||= now;
			const before = seen[trouble] ?? 0;
			seen[trouble] = before + 1;
			if (trouble === "network") {
				return now - since < NETWORK_MS
					? again(Math.min(1000 * 2 ** before, 10_000))
					: GIVE_UP;
			}
			return STEPS[trouble][before] ?? GIVE_UP;
		},
	};
}

/** What a fatal error of hls.js is; "plan" when the account may not play. */
export function troubleOf(
	error: Pick<ErrorData, "type"> & { response?: { code?: number } },
): Trouble | "plan" {
	if (error.type !== "networkError") {
		return "format";
	}
	const status = error.response?.code ?? 0;
	if (status === 403) {
		return "plan";
	}
	if (status >= 500) {
		return "server";
	}
	return status >= 400 ? "gone" : "network";
}

const RESETS = 3;
const RESETS_WITHIN_MS = 10_000;

/**
 * Tells which errors of hls.js the film does not get over by itself. A file the
 * browser cannot read is never fatal there: hls.js opens it anew without end.
 */
export function createSpotter(now: () => number = () => performance.now()) {
	let resets: number[] = [];
	return (
		error: Parameters<typeof troubleOf>[0] &
			Pick<ErrorData, "fatal" | "details">,
	): Trouble | "plan" | null => {
		if (error.fatal) {
			return troubleOf(error);
		}
		if (error.details !== "mediaSourceRequiresReset") {
			return null;
		}
		const at = now();
		resets = [...resets.filter((time) => at - time < RESETS_WITHIN_MS), at];
		if (resets.length < RESETS) {
			return null;
		}
		resets = [];
		return "format";
	};
}

const AFTER_FAILURE_MS = [2000, 5000, 10_000, 20_000, 30_000];
const AFTER_NOTHING_MS = [3000, 10_000];

/** The wait before a title that brought nothing is searched again; undefined when it is not. */
export function searchAgainAfter(
	attempt: number,
	failed: boolean,
): number | undefined {
	return (failed ? AFTER_FAILURE_MS : AFTER_NOTHING_MS)[attempt];
}
