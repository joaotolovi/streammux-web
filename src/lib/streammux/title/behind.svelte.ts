import type { UiSettings } from "#lib/settings/ui-settings.js";

/** What this browser can take a trailer or a film for: nothing on a metered network, nor for who wants no motion. */
export function playsBehind(chosen: UiSettings["behindTitle"]) {
	const { connection } = navigator as Navigator & {
		connection?: { saveData?: boolean; type?: string };
	};
	const still =
		connection?.saveData ||
		connection?.type === "cellular" ||
		window.matchMedia("(prefers-reduced-motion: reduce)").matches;
	return still ? "nothing" : chosen;
}

/** A piece of the film, asked from StreamMux while the page is open. */
export class FilmBehind {
	url = $state<string | null>(null);
	/** The search of the page may go out: it takes the answer this one brings. */
	asked = $state(false);
	#source: EventSource | null = null;

	open(type: string, id: string, atSeconds: number) {
		const query = new URLSearchParams({ type, id, at: String(atSeconds) });
		const source = new EventSource(`/api/behind?${query}`);
		this.#source = source;
		source.addEventListener("open", () => (this.asked = true));
		source.addEventListener("preview", (event) => {
			this.url = JSON.parse(event.data).url;
		});
		const over = () => {
			this.asked = true;
			source.close();
		};
		source.addEventListener("end", over);
		source.addEventListener("error", over);
	}

	close() {
		this.#source?.close();
		this.#source = null;
		this.url = null;
		this.asked = false;
	}
}
