import { untrack } from "svelte";
import { searchAgainAfter } from "./retries.ts";

/**
 * Searches a title again, more than once, before the page says that nothing
 * came. `searching` is true until then.
 */
export function createSearchAgain(deps: {
	title: () => string;
	/** What the last search came to; null while it runs or once there is a stream. */
	came: () => "failed" | "nothing" | null;
	search: () => Promise<void>;
}) {
	let attempt = $state(0);
	let gaveUp = $state(false);

	$effect(() => {
		void deps.title();
		return () => {
			attempt = 0;
			gaveUp = false;
		};
	});

	$effect(() => {
		const came = deps.came();
		if (!came || gaveUp) {
			return;
		}
		const wait = searchAgainAfter(attempt, came === "failed");
		if (wait === undefined) {
			gaveUp = true;
			return;
		}
		let left = false;
		const timer = setTimeout(async () => {
			await untrack(deps.search);
			if (!left) {
				attempt += 1;
			}
		}, wait);
		return () => {
			left = true;
			clearTimeout(timer);
		};
	});

	return {
		get searching() {
			return deps.came() !== null && !gaveUp;
		},
		/** Asked for by hand: from the start. */
		restart() {
			attempt = 0;
			gaveUp = false;
		},
	};
}
