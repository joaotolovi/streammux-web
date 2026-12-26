import { languageMatches } from "#lib/player/format.js";
import type { SubtitleOption, SubtitleTrack } from "#lib/player/types.js";
import { createSubtitleCatalog } from "./subtitle-catalog.svelte.ts";
import { createSubtitleSelection } from "./subtitle-selection.svelte.ts";
import { createSubtitleShortcuts } from "./subtitle-shortcuts.svelte.ts";

/**
 * Wires the subtitle catalog, selection, and shortcuts pieces together —
 * see each of those for what they actually own. This is just the glue: the
 * `<video>` element's own `textTracks` is the shared thread running through
 * all three, so the `<track>` elements themselves stay in the caller's
 * template (they must be children of `<video>`).
 */
export function createSubtitleController(deps: {
	tracks: () => SubtitleTrack[];
	video: () => HTMLVideoElement | null;
	preferredLanguage: () => string;
	initialOffset: () => number;
	onOffset: (offset: number) => void;
}) {
	const catalog = createSubtitleCatalog({
		tracks: deps.tracks,
		video: deps.video,
	});
	const selection = createSubtitleSelection({
		catalog,
		video: deps.video,
		initialOffset: deps.initialOffset,
		onOffset: deps.onOffset,
	});
	const shortcuts = createSubtitleShortcuts({
		catalog,
		selection: selection.state,
		setCaption: selection.setCaption,
		preferredLanguage: deps.preferredLanguage,
		languageMatches,
	});

	let kept: SubtitleOption | undefined;
	/** The film goes on in another link: a caption it carries is looked for again there. */
	function keep() {
		const { activeCaption } = selection.state;
		kept = catalog.options.find(
			(option) => option.embedded && option.key === activeCaption,
		);
	}
	/** Which of the other link's captions, `tracks`, is the kept one. */
	function pickAgain<Track extends { lang?: string; name: string }>(
		tracks: readonly Track[],
	): Track | undefined {
		if (!kept) {
			return;
		}
		const { lang, addonName } = kept;
		kept = undefined;
		const same = tracks.filter((track) => (track.lang ?? "") === lang);
		return same.find((one) => one.name === addonName) ?? same[0];
	}

	return {
		keep,
		pickAgain,
		get options() {
			return catalog.options;
		},
		get ready() {
			return catalog.ready;
		},
		get failed() {
			return catalog.failed;
		},
		get activeCaption() {
			return selection.state.activeCaption;
		},
		get pendingCaption() {
			return selection.state.pendingCaption;
		},
		get subtitleOffset() {
			return selection.state.subtitleOffset;
		},
		setCaption: selection.setCaption,
		/** The viewer's pick: no auto-pick replaces it on this source. */
		choose: shortcuts.choose,
		nudgeSubtitleOffset: selection.nudgeSubtitleOffset,
		cycleCaption: shortcuts.cycleCaption,
		trySelectPreferred: shortcuts.trySelectPreferred,
		/** New source: its own tracks, choice and offset start over. */
		reset() {
			catalog.retireEmbedded();
			shortcuts.reset();
			selection.resetOffset();
		},
	};
}
