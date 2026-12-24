import { browserSpeed, measureDownload, saveBrowserSpeed } from "./speed.ts";

const TESTED_AT = "smx_speed_at";
const FRESH_MS = 30 * 60_000;
/** The first search waits for the first test, never longer than this. */
const LONGEST_MS = 6000;

function testedLately(): boolean {
	const age = Date.now() - Number(localStorage.getItem(TESTED_AT) ?? 0);
	return age >= 0 && age < FRESH_MS;
}

/** Measures this network when the app opens, before any film. */
class SpeedTest {
	/** A search may go out: the speed is known, or could not be measured. */
	ready = $state(false);
	#test: Promise<void> | null = null;

	/** Follows this network until the returned function is called. */
	watch(): () => void {
		this.ready = browserSpeed() > 0;
		const limit = setTimeout(() => (this.ready = true), LONGEST_MS);
		const back = () => {
			if (document.visibilityState === "visible") {
				this.#look();
			}
		};
		// Back online may be another network.
		const online = () => this.#look(true);
		document.addEventListener("visibilitychange", back);
		window.addEventListener("online", online);
		this.#look();
		return () => {
			clearTimeout(limit);
			document.removeEventListener("visibilitychange", back);
			window.removeEventListener("online", online);
		};
	}

	#look(again = false) {
		const playing = Array.from(document.querySelectorAll("video")).some(
			(video) => !video.paused,
		);
		const known = browserSpeed() > 0 && testedLately();
		if (this.#test || playing || (known && !again)) {
			return;
		}
		this.#test = this.#run().finally(() => {
			this.#test = null;
			this.ready = true;
		});
	}

	async #run() {
		try {
			const mbps = await this.#measure();
			if (mbps > 0) {
				saveBrowserSpeed(mbps);
				localStorage.setItem(TESTED_AT, String(Date.now()));
			}
		} catch {
			// Not measured now: films measure it, and the next visit tries again.
		}
	}

	async #measure(): Promise<number> {
		const signal = AbortSignal.timeout(15_000);
		const asked = await fetch("/speed-test", { method: "POST", signal });
		if (!asked.ok) {
			return 0;
		}
		const { url, ticket } = (await asked.json()) as {
			url: string;
			ticket: string;
		};
		const answer = await fetch(url, {
			headers: { authorization: `Bearer ${ticket}` },
			credentials: "omit",
			cache: "no-store",
			referrerPolicy: "no-referrer",
			signal,
		});
		return answer.ok && answer.body ? await measureDownload(answer.body) : 0;
	}
}

export const speedTest = new SpeedTest();
