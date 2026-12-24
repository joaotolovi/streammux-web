<script lang="ts">
	import ArrowLeftIcon from "@lucide/svelte/icons/arrow-left";
	import LockIcon from "@lucide/svelte/icons/lock";
	import RotateCcwIcon from "@lucide/svelte/icons/rotate-ccw";
	import TriangleAlertIcon from "@lucide/svelte/icons/triangle-alert";
	import { untrack } from "svelte";
	import { similarTitles } from "#lib/addons/addons.remote.js";
	import { Button } from "#lib/components/ui/button/index.js";
	import { streamed } from "#lib/core/stream.svelte.js";
	import { pageTitle } from "#lib/core/title.svelte.js";
	import { m } from "#lib/i18n/index.js";
	import PlayerEndPanel from "#lib/player/components/end-panel.svelte";
	import PlayerEpisodesPanel from "#lib/player/components/episodes-panel.svelte";
	import PlaybackLoading from "#lib/player/components/playback-loading.svelte";
	import UpNextCard from "#lib/player/components/up-next-card.svelte";
	import VideoPlayer from "#lib/player/components/video-player.svelte";
	import { createEpisodeHandoff } from "#lib/player/state/episode-handoff.svelte.js";
	import { saveUiSettings } from "#lib/settings/settings.remote.js";
	import { theme } from "#lib/settings/theme.svelte.js";
	import type { UiSettings } from "#lib/settings/ui-settings.js";
	import { planMissing, streamToPlay } from "#lib/streammux/answer.js";
	import PlanMissingHint from "#lib/streammux/plan-missing-hint.svelte";
	import { createSearchAgain } from "#lib/streammux/search-again.svelte.js";
	import { APPS_URL } from "#lib/streammux/site.js";
	import { sync } from "#lib/sync/store.svelte.js";
	import { createPickedLanguages } from "#lib/watch/picked-languages.svelte.js";
	import {
		audioRiskyHere,
		playbackHandoff,
		recallPick,
		rememberPick,
		type SelectedStream,
		selectedStream,
	} from "#lib/watch/playback.svelte.js";
	import {
		assemblePlaybackContext,
		metaEpisodeSlot,
		parseVideoId,
		resumePoint,
		resumeRowFor,
		titleProgressFor,
	} from "#lib/watch/playback-context.js";
	import {
		describeStream,
		type ResolvedStream,
	} from "#lib/watch/stream-format.js";
	import { resolveStreams } from "#lib/watch/watch.remote.js";
	import { browser } from "$app/env";
	import { goto, replaceState } from "$app/navigation";
	import { resolve } from "$app/paths";
	import { page } from "$app/state";

	let { data } = $props();

	const type = $derived(page.params.type ?? "movie");
	const id = $derived(page.params.id ?? "");
	// Everything progress needs is in the URL: saves and the resume lookup
	// never wait on the meta.
	const parsed = $derived(parseVideoId(type, id));
	const episodeTag = $derived(
		type === "series" && parsed.season != null && parsed.episode != null
			? `S${parsed.season}E${parsed.episode}`
			: null,
	);

	// Meta / resume / next-episode context comes from the load, streamed, so
	// the player shell still paints on navigation but doesn't then pay for a
	// client round trip to find out what it's playing.
	const contextStream = streamed(
		() => data.context,
		null as Awaited<typeof data.context>,
	);
	type PlaybackCtx = NonNullable<Awaited<typeof data.context>>;
	const upcomingStream = streamed(() => data.upcoming, null);
	// Resume: the local sync store answers instantly (and knows this tab's
	// latest save); the streamed server pull covers a cold store.
	const resumeStream = streamed(() => data.resume, null);
	// Any key spelling counts (an episode marked from /detail under the URL
	// id); saves still go under this video's own progress key.
	const localResume = $derived(
		resumePoint(resumeRowFor(sync.progress, type, id)),
	);
	const resume = $derived(localResume ?? resumeStream.current);
	// Until the resume position is known, a save could overwrite it with the
	// first few seconds of a fresh start.
	const resumeKnown = $derived(
		localResume !== null || sync.authoritative || resumeStream.ready,
	);
	const contextReady = $derived(contextStream.ready);
	const contextFallback = $derived({
		...assemblePlaybackContext({ type, id, meta: undefined }),
		heading: m.common_loading(),
	});
	const context = $derived<PlaybackCtx>(
		contextStream.current ?? contextFallback,
	);

	$effect(() => {
		if (contextReady) {
			pageTitle.set(context.heading);
		}
	});

	// In-player episode drawer (series only).
	let episodesOpen = $state(false);
	const isSeries = $derived(context.metaType === "series");
	const hasEpisodes = $derived(isSeries && context.episodes.length > 0);
	const nextVideoId = $derived(context.next?.videoId ?? null);
	$effect(() => {
		void page.params.id;
		episodesOpen = false;
	});

	// Matched by (season, episode) as well as id, so rows saved under a
	// namespaced episode id and rows marked from the detail page both count.
	// Local only: empty until the sync store has loaded, milliseconds in.
	const episodeProgress = $derived(
		hasEpisodes
			? titleProgressFor(sync.progress, type, context.contentId, {
					videos: context.episodes.map((entry) => ({
						id: entry.videoId,
						title: entry.title,
						season: entry.season,
						episode: entry.episode,
					})),
					history: sync.history,
				})
			: {},
	);

	function playVideo(videoId: string) {
		episodesOpen = false;
		hold.go(resolve(`player/series/${encodeURIComponent(videoId)}`));
	}

	// What a reload must bring back rides in the query string : the stream (by
	// key, see `rememberPick`), the position, the boost and the audio track. Read
	// once per video; the writes below never re-trigger it.
	const restored = $derived.by(() => {
		void id;
		return untrack(() => {
			const query = page.url.searchParams;
			const number = (name: string) =>
				query.has(name) && Number.isFinite(Number(query.get(name)))
					? Number(query.get(name))
					: null;
			return {
				stream: query.get("stream"),
				time: number("t"),
				boost: number("boost"),
				audio: number("audio"),
			};
		});
	});

	function setQuery(patch: Record<string, string | null>) {
		if (!browser) {
			return;
		}
		const url = new URL(location.href);
		for (const [name, value] of Object.entries(patch)) {
			if (value === null) {
				url.searchParams.delete(name);
			} else {
				url.searchParams.set(name, value);
			}
		}
		if (url.href === location.href) {
			return;
		}
		try {
			replaceState(url, page.state);
		} catch {
			// router not up yet : the next progress tick writes it
		}
	}

	// The stream the title page just found; else the one the URL names (a
	// reload); else the tab's last pick; else resolve one here on a cold load.
	const handed = $derived(
		playbackHandoff.fresh(id) ??
			recallPick(id, restored.stream, theme.current.linkCacheDays) ??
			playbackHandoff.take(id),
	);
	// The load resolves them; a URL naming a stream this browser doesn't hold
	// (opened elsewhere), or a retry, asks from here.
	const loadedStreams = streamed(
		() => data.streams ?? undefined,
		null as ResolvedStream[] | null,
	);
	const streamsQuery = $derived(
		handed || data.streams !== null ? undefined : resolveStreams({ type, id }),
	);
	/** What a later search of this title came to. */
	let searched = $state.raw<{ id: string; streams: ResolvedStream[] | null }>();
	const later = $derived(searched?.id === id ? searched : undefined);
	const streams = $derived(
		later
			? later.streams
			: streamsQuery
				? (streamsQuery.current?.streams ?? null)
				: loadedStreams.current,
	);
	const autoStream = $derived(streamToPlay(streams));
	const noPlan = $derived(planMissing(streams));

	const active = $derived(
		handed ??
			(autoStream
				? selectedStream(id, autoStream, describeStream(autoStream).title)
				: null),
	);

	// Known first: StreamMux opens the film at the position it is asked for.
	// Nothing to check about codecs: it only sends what this browser said it
	// plays, and the source's label names what it has before any conversion.
	const playableSrc = $derived(resumeKnown ? (active?.url ?? null) : null);
	// The stream fan-out rejected (addon host down, CORS, network) : a distinct
	// state from "still loading" so the shell can offer a retry instead of
	// spinning forever.
	const streamsError = $derived(
		!handed &&
			(later
				? later.streams === null
				: streamsQuery
					? streamsQuery.error != null
					: loadedStreams.ready && loadedStreams.current === null),
	);
	// A title that brought nothing is searched again before anybody hears of it.
	const searchAgain = createSearchAgain({
		title: () => id,
		came: () => {
			if (active || noPlan) {
				return null;
			}
			return streamsError ? "failed" : streams && "nothing";
		},
		search: async () => {
			const asked = id;
			searched = { id: asked, streams: await searchStreams(asked) };
		},
	});

	const resolving = $derived(
		active ? !resumeKnown : !(streams || streamsError) || searchAgain.searching,
	);
	/** The title's streams now, whatever was answered before; null when StreamMux did not answer. */
	async function searchStreams(videoId: string) {
		try {
			const query = resolveStreams({ type, id: videoId, fresh: true });
			await query.refresh();
			return query.current?.streams ?? null;
		} catch {
			return null;
		}
	}

	/** Mid-film: the link the title plays from now. */
	async function searchLink(): Promise<string | null> {
		const found = await searchStreams(id);
		return (found && streamToPlay(found)?.url) ?? null;
	}
	// Next episode: same <video> (Android's PiP) until its stream resolves.
	const hold = createEpisodeHandoff({
		id: () => id,
		playable: () => playableSrc,
		loading: () => resolving,
	});

	/** Looks for a source again from scratch, at the position in the URL. */
	function startOver() {
		playbackHandoff.clear();
		const url = new URL(location.href);
		url.searchParams.delete("stream");
		location.replace(url.href);
	}

	// The chosen stream's label hints at a codec the browser can't decode for
	// audio : used to make the player's no-sound detection more eager.
	const audioRisky = $derived(
		handed
			? handed.audioRisky
			: autoStream
				? audioRiskyHere(autoStream)
				: false,
	);

	// Bumped by "Watch again" to remount the player and replay from the start.
	let replayNonce = $state(0);

	// Once this page has reported progress, the URL's position is history : a
	// player remounted on another source resumes from the saved one.
	let progressed = $state(false);

	// Always pick up where the viewer left off : no "resume vs start over" prompt.
	// The URL's own position (a reload) beats the saved one. "Watch again"
	// (replayNonce > 0) restarts from the top.
	const startTime = $derived(
		replayNonce > 0
			? 0
			: ((progressed ? null : restored.time) ??
					(resume ? resume.position / 1000 : 0)),
	);

	// Boost and audio track as the viewer last set them, for the query string
	// and for a player remounted on another source.
	const restoredSettings = () => ({
		boost: restored.boost ?? 1,
		audio: restored.audio,
		subtitleOffset: 0,
	});
	let playbackSettings = $state(untrack(restoredSettings));
	$effect(() => {
		playbackSettings = restoredSettings();
	});

	// The languages to start on : the viewer's pick, carried across episodes,
	// then the profile's.
	const picked = createPickedLanguages({
		settings: () => theme.current,
		appAudio: () => data.appAudio,
		deviceLanguages: () => (browser ? navigator.languages : []),
	});

	// "S1E2 · Name" from the meta, never the stream's release name (that lives
	// in the Sources drawer). Addons that don't name episodes send "Episode 2",
	// which would only repeat the tag.
	const episodeName = $derived(
		context.info.episodeTitle &&
			!/^episode\s*\d+$/i.test(context.info.episodeTitle.trim())
			? context.info.episodeTitle
			: null,
	);
	const subheading = $derived(
		episodeTag && episodeName ? `${episodeTag} · ${episodeName}` : episodeTag,
	);
	const playerInfo = $derived({
		...context.info,
		episodeTitle: episodeTag
			? (episodeName ?? m.watch_episode_n({ number: parsed.episode ?? 0 }))
			: null,
	});

	const subtitles = streamed(() => data.subtitles, []);

	function saveSubtitleAppearance(patch: Partial<UiSettings>) {
		const next = { ...theme.current, ...patch };
		theme.preview(next);
		void saveUiSettings(next);
	}

	const selection = $derived<SelectedStream | null>(
		active?.url
			? {
					videoId: id,
					url: active.url,
					externalUrl: active.externalUrl ?? null,
					notWebReady: Boolean(active.notWebReady),
					label: active.label ?? context.heading,
					addonName: active.addonName ?? "",
					infoHash: active.infoHash ?? null,
					audioRisky,
					videoRisky: false,
					videoCodec: null,
					bingeGroup: active.bingeGroup ?? null,
					requestHeaders: active.requestHeaders,
				}
			: null,
	);

	// Name the playing stream and the player settings in the URL. An audio track
	// index means nothing on another stream, so a new stream drops it.
	let namedStream: string | null = null;
	$effect(() => {
		if (!selection) {
			return;
		}
		const key = untrack(() => rememberPick(selection));
		if (namedStream !== null && namedStream !== key) {
			playbackSettings.audio = null;
		}
		namedStream = key;
		const { boost, audio } = playbackSettings;
		setQuery({
			stream: key,
			boost: boost > 1 ? String(boost) : null,
			audio: audio === null ? null : String(audio),
		});
	});

	// Bound to the video the player mounted for: its last save can land after
	// a navigation, and must neither go under the new id nor touch the new URL.
	function progressReporter() {
		const path = page.url.pathname;
		// The meta's own season/episode win: per-season episode ids
		// (kitsu:48649:12 is S2E12) parse as season 1.
		const slot =
			type === "series" ? metaEpisodeSlot(context.episodes, id) : null;
		const record = {
			contentId: parsed.contentId,
			contentType: type === "series" ? ("series" as const) : ("movie" as const),
			videoId: id,
			season: slot?.season ?? parsed.season ?? null,
			episode: slot?.episode ?? parsed.episode ?? null,
		};
		let known = false;
		return (position: number, duration: number) => {
			if (page.url.pathname === path) {
				known ||= resumeKnown;
				progressed = true;
				setQuery({ t: String(Math.floor(position)) });
			}
			if (!known) {
				return;
			}
			sync.saveProgress({
				...record,
				position: position * 1000,
				duration: duration * 1000,
			});
		};
	}

	// Detail page keys on the base content id, not an episode's `video_id`.
	const detailHref = $derived(
		resolve(
			`detail/${encodeURIComponent(type)}/${encodeURIComponent(context.contentId)}`,
		),
	);

	// Intro / outro timestamps (TheIntroDB) : power "Skip intro" and the
	// outro handoff (next-episode card / end-of-show panel).
	const segmentsStream = streamed(() => data.segments, null);
	const segments = $derived(segmentsStream.current);

	// Two end states: "up next" (there is a next episode) and "end of show"
	// (there isn't : shrink the player, show suggestions).
	let upNextVisible = $state(false);
	let endOfShow = $state(false);

	const suggestionsQuery = $derived(
		endOfShow
			? similarTitles({
					type: context.metaType,
					id: context.contentId,
					genres: context.genres,
				})
			: undefined,
	);

	const suggestions = $derived(
		(suggestionsQuery?.current?.metas ?? []).slice(0, 12),
	);

	function cancelUpNext() {
		upNextVisible = false;
	}

	function goToNext() {
		const target = context.next;
		cancelUpNext();
		if (target) {
			hold.go(resolve(`player/series/${encodeURIComponent(target.videoId)}`));
		}
	}

	function openUpNext() {
		if (context.next) {
			upNextVisible = true;
		}
	}

	// True once the video element actually fired `ended` (vs. just crossing the
	// outro timestamp mid-credits) : "Back to video" then won't `play()`, which restarts.
	let trueEnd = $state(false);

	// Fired once when playback reaches the credits, and again on the real `ended`
	// event as a fallback (when there's no outro timestamp).
	function reachedEnd(ended = false) {
		trueEnd = ended;
		if (context.next && !ended && theme.current.autoSkipSegments) {
			goToNext();
		} else if (context.next) {
			openUpNext();
		} else {
			endOfShow = true;
		}
	}

	// The end-of-show takeover shouldn't leave the credits blaring under it.
	$effect(() => {
		if (endOfShow) {
			document.querySelector("video")?.pause();
		}
	});

	// Dismiss the takeover and keep watching from where we are (post-credits
	// scene, or just finishing the credits).
	function backToVideo() {
		endOfShow = false;
		cancelUpNext();
		if (!trueEnd) {
			queueMicrotask(() => void document.querySelector("video")?.play());
		}
	}

	function watchAgain() {
		setQuery({ t: null });
		endOfShow = false;
		trueEnd = false;
		cancelUpNext();
		replayNonce += 1;
	}

	$effect(() => {
		void page.params.id;
		endOfShow = false;
		replayNonce = 0;
		trueEnd = false;
		namedStream = null;
		progressed = false;
		return cancelUpNext;
	});

	// Leaving the player always lands on this title's detail page. `history.back()`
	// is a guess : it can bounce to whatever was open before, or out of the app
	// when the player was opened directly : and the old fallback used the *video*
	// id, so an episode (`tt0903747:1:1`) built a detail URL for a title that
	// doesn't exist. `replaceState` so the player doesn't sit in the history for
	// the browser's own back button to return to.
	function goBack() {
		void goto(
			resolve(
				`detail/${encodeURIComponent(context.metaType)}/${encodeURIComponent(context.contentId)}`,
			),
			{ replaceState: true },
		);
	}
</script>

<!-- Always the dark palette: video is dark media, and the panels, pills and
     scrims inside use theme tokens that went pale in light mode. The accent /
     AMOLED attributes repeat the root's because `.dark` redeclares them. -->
<div
  class="dark fixed inset-0 z-40 flex items-center justify-center bg-black text-white"
  data-player
  data-accent={theme.current.accent}
  data-amoled={theme.current.darkStyle === "amoled" ? "true" : undefined}
>
  <h1 class="sr-only">{context.heading}</h1>

  {#if !hold.src}
    <button
      type="button"
      onclick={goBack}
      class="absolute top-4 left-4 z-20 flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 text-sm font-medium ring-1 ring-white/15 backdrop-blur-md transition hover:bg-white/20"
    >
      <ArrowLeftIcon class="size-4" /> {m.common_back()}
    </button>
  {/if}

  {#if !hold.src && (context.background ?? context.poster)}
    <img
      src={context.background ?? context.poster}
      alt=""
      class="pointer-events-none absolute inset-0 size-full scale-105 object-cover opacity-25 blur-[2px]"
    />
  {/if}

  {#if hold.src}
    {#if endOfShow}
      <PlayerEndPanel
        heading={context.heading}
        {detailHref}
        {suggestions}
        onBack={goBack}
        onWatchAgain={watchAgain}
        onResume={backToVideo}
        upcoming={upcomingStream.current}
      />
    {/if}

    <!-- Same <video> across sources: only "Watch again" remounts it. -->
    {#key replayNonce}
      <VideoPlayer
        src={hold.src}
        pending={hold.pending}
        fill
        drawerOpen={episodesOpen}
        poster={context.background ?? context.poster}
        posterImage={context.poster}
        info={playerInfo}
        {detailHref}
        logo={context.logo}
        title={context.heading}
        {subheading}
        {startTime}
        subtitles={[
          ...subtitles.current,
        ]}
        certification={context.certification}
        genres={context.genres}
        touchGestures={theme.current.touchGestures}
        subtitleSize={theme.current.subtitleSize}
        subtitleColor={theme.current.subtitleColor}
        subtitleBackground={theme.current.subtitleBackground}
        subtitleOutline={theme.current.subtitleOutline}
        preferredLanguage={picked.subtitles}
        audioLanguages={picked.audio}
        initialAudioTrack={playbackSettings.audio}
        initialBoost={playbackSettings.boost}
        initialSubtitleOffset={playbackSettings.subtitleOffset}
        onPlaybackSettings={(patch) => {
          picked.pick(patch);
          playbackSettings = {
            boost: patch.boost ?? playbackSettings.boost,
            audio: patch.audioTrack ?? playbackSettings.audio,
            subtitleOffset:
              patch.subtitleOffset ?? playbackSettings.subtitleOffset,
          };
        }}
        {audioRisky}
        introStart={segments?.intro?.start ?? null}
        introEnd={segments?.intro?.end ?? null}
        outroStart={segments?.credits?.start ?? null}
        minimized={endOfShow}
        keepImmersive={hold.keepImmersive}
        onRestore={backToVideo}
        onProgress={progressReporter()}
        onEnded={() => reachedEnd(true)}
        onRetry={startOver}
        searchAgain={searchLink}
        onOutro={() => reachedEnd(false)}
        onBack={goBack}
        onSubtitleAppearance={saveSubtitleAppearance}
        onEpisodes={hasEpisodes ? () => (episodesOpen = true) : undefined}
        onNext={nextVideoId ? goToNext : undefined}
      />
    {/key}

    {#if upNextVisible && context.next}
      <UpNextCard
        next={context.next}
        seconds={theme.current.autoPlayNext ? theme.current.upNextSeconds : null}
        onNext={goToNext}
        onDismiss={cancelUpNext}
      />
    {/if}
  {:else if resolving}
    <PlaybackLoading
      backdrop={context.background ?? context.poster}
      logo={context.logo}
      title={context.heading}
      certification={context.certification}
      genres={context.genres}
      label={m.watch_finding_stream()}
    />
  {:else if streamsError}
    <div
      class="relative z-10 flex max-w-md flex-col items-center gap-3 px-6 text-center"
    >
      <TriangleAlertIcon class="size-8 text-destructive" />
      <p class="text-lg font-semibold">{m.smx_unreachable()}</p>
      <p class="text-sm text-white/60">
        {m.watch_stream_error_body()}
      </p>
      <div class="flex flex-wrap items-center justify-center gap-2">
        <Button onclick={searchAgain.restart}>
          <RotateCcwIcon data-icon="inline-start" /> {m.common_try_again()}
        </Button>
      </div>
    </div>
  {:else}
    <div
      class="relative z-10 flex max-w-md flex-col items-center gap-4 px-6 text-center"
    >
      {#if noPlan}
        <LockIcon class="size-8" />
        <p class="text-lg font-semibold">{m.smx_plan_missing()}</p>
        <p class="text-sm text-white/70"><PlanMissingHint missing={noPlan} /></p>
      {:else}
        <p class="text-lg font-semibold">{m.smx_nothing_plays_here()}</p>
        <p class="text-sm text-white/70">{m.smx_nothing_plays_here_body()}</p>
        <div class="flex flex-wrap items-center justify-center gap-2">
          <Button
            href={APPS_URL}
            target="_blank"
            rel="noopener noreferrer">{m.smx_get_the_apps()}</Button
          >
          <Button variant="secondary" onclick={startOver}
            >{m.common_try_again()}</Button
          >
        </div>
      {/if}
    </div>
  {/if}

  {#if episodesOpen && hasEpisodes}
    <PlayerEpisodesPanel
      episodes={context.episodes}
      currentVideoId={context.videoId}
      progress={episodeProgress}
      onClose={() => (episodesOpen = false)}
      onSelect={playVideo}
    />
  {/if}
</div>

<style>
  /* The player covers the page: the page underneath must not scroll or show a
     scrollbar beside it. */
  :global(html:has([data-player])) {
    overflow: hidden;
  }
</style>
