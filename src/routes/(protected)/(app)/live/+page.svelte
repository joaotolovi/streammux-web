<script lang="ts">
	import ChevronLeftIcon from "@lucide/svelte/icons/chevron-left";
	import ChevronRightIcon from "@lucide/svelte/icons/chevron-right";
	import MaximizeIcon from "@lucide/svelte/icons/maximize";
	import PlayIcon from "@lucide/svelte/icons/play";
	import SearchIcon from "@lucide/svelte/icons/search";
	import StarIcon from "@lucide/svelte/icons/star";
	import TvIcon from "@lucide/svelte/icons/tv";
	import Volume2Icon from "@lucide/svelte/icons/volume-2";
	import VolumeXIcon from "@lucide/svelte/icons/volume-x";
	import XIcon from "@lucide/svelte/icons/x";
	import { onMount } from "svelte";
	import EmptyState from "#lib/components/feedback/empty-state.svelte";
	import { Button } from "#lib/components/ui/button/index.js";
	import { Input } from "#lib/components/ui/input/index.js";
	import { pageTitle } from "#lib/core/title.svelte.js";
	import { getLocale, m } from "#lib/i18n/index.js";
	import ChannelLogo from "#lib/live/channel-logo.svelte";
	import ChannelVideo from "#lib/live/channel-video.svelte";
	import {
		channelLink,
		channelsOf,
		guideCells,
		type LiveChannel,
		type LiveSection,
		type LiveShow,
		neighbour,
		progress,
		searchChannels,
		showAt,
	} from "#lib/live/lineup.js";
	import { live } from "#lib/live/live.svelte.js";
	import PlanMissingHint from "#lib/streammux/plan-missing-hint.svelte";
	import { syncOwner } from "#lib/sync/types.js";
	import { cn } from "#lib/utils.js";

	pageTitle.set(m.smx_tv_title());

	let { data } = $props();

	const HALF_HOUR = 1800;
	const WINDOW = 3 * 3600;
	const FURTHEST = 8 * 3600;
	const ROW = 68;
	const EXTRA_ROWS = 6;
	const WATCHED_MS = 15_000;
	const OVERLAY_MS = 3500;

	let now = $state(Math.floor(Date.now() / 1000));
	let chosen = $state<LiveSection | null>(null);
	let search = $state("");
	let playing = $state.raw<LiveChannel | null>(null);
	let among = $state.raw<LiveChannel[]>([]);
	let picked = $state.raw<{ channel: LiveChannel; show?: LiveShow } | null>(
		null,
	);
	let shift = $state(0);

	const { lineup } = $derived(live);
	const sections = $derived<{ value: LiveSection; label: string }[]>(
		lineup
			? [
					...(live.favorites.length > 0
						? [{ value: "favorites" as const, label: m.smx_tv_favorites() }]
						: []),
					...(live.recent.length > 0
						? [{ value: "recent" as const, label: m.smx_tv_recent() }]
						: []),
					...lineup.folders.map((label, value) => ({ value, label })),
				]
			: [],
	);
	const section = $derived(
		sections.some(({ value }) => value === chosen) ? (chosen ?? 0) : 0,
	);
	const channels = $derived.by(() => {
		if (!lineup) {
			return [];
		}
		return search.trim()
			? searchChannels(lineup, search, now)
			: channelsOf(lineup, section, live.favorites, live.recent);
	});

	// The timetable's window moves on by half hours.
	const from = $derived(now - (now % HALF_HOUR) + shift);
	const to = $derived(from + WINDOW);
	const hours = $derived(
		Array.from(
			{ length: WINDOW / HALF_HOUR },
			(_, index) => from + index * HALF_HOUR,
		),
	);
	const clock = new Intl.DateTimeFormat(getLocale(), {
		hour: "2-digit",
		minute: "2-digit",
	});
	const time = (at: number) => clock.format(at * 1000);
	const showsOf = (channel: LiveChannel) =>
		live.guide[channel.id]?.length
			? live.guide[channel.id]
			: (channel.shows ?? []);

	// What the top describes: the one picked, else the one playing.
	const focus = $derived(
		picked ??
			(playing ? { channel: playing } : null) ??
			(channels[0] ? { channel: channels[0] } : null),
	);
	const focusShow = $derived(
		focus
			? ((picked?.show &&
					showsOf(focus.channel).find(
						(show) => show.start === picked?.show?.start,
					)) ??
					picked?.show ??
					showAt(showsOf(focus.channel), now))
			: undefined,
	);
	const playingShow = $derived(
		playing ? showAt(showsOf(playing), now) : undefined,
	);
	const link = $derived(
		lineup && playing ? channelLink(lineup, playing) : null,
	);

	// Only the rows on screen exist: a folder can have hundreds of channels.
	let list = $state<HTMLElement | null>(null);
	let first = $state(0);
	let rows = $state(20);
	function measure() {
		if (!list) {
			return;
		}
		const above = Math.max(0, -list.getBoundingClientRect().top);
		first = Math.max(0, Math.floor(above / ROW) - EXTRA_ROWS);
		rows = Math.ceil(window.innerHeight / ROW) + 2 * EXTRA_ROWS;
	}
	const shown = $derived(channels.slice(first, first + rows));

	$effect(() => {
		if (channels && list) {
			measure();
		}
	});
	$effect(() => {
		const ids = shown.map(({ id }) => id);
		const timer = setTimeout(() => live.loadGuide(ids), 150);
		return () => clearTimeout(timer);
	});
	$effect(() => {
		const id = playing?.id;
		if (id === undefined) {
			return;
		}
		const timer = setTimeout(() => live.watched(id), WATCHED_MS);
		return () => clearTimeout(timer);
	});

	onMount(() => {
		live.attach(syncOwner(data.accountKey ?? "", data.profile.profile_index));
		live.refresh();
		const tick = setInterval(() => {
			now = Math.floor(Date.now() / 1000);
			if (!document.hidden) {
				live.refresh();
			}
		}, 15_000);
		return () => clearInterval(tick);
	});

	function watch(channel: LiveChannel) {
		if (lineup && channelLink(lineup, channel)) {
			among = channels;
			playing = channel;
			picked = null;
		} else {
			picked = { channel };
		}
	}
	function pick(channel: LiveChannel, show: LiveShow | null) {
		if (show && show.start > now) {
			picked = { channel, show };
		} else {
			watch(channel);
		}
	}
	function zap(step: number) {
		const next = playing && neighbour(among, playing.id, step);
		if (next) {
			playing = next;
			picked = null;
			wake();
		}
	}

	// Full screen
	let stage = $state<HTMLElement | null>(null);
	let video = $state<HTMLVideoElement | null>(null);
	let full = $state(false);
	let awake = $state(true);
	let muted = $state(false);
	let sleep: ReturnType<typeof setTimeout>;
	function wake() {
		awake = true;
		clearTimeout(sleep);
		sleep = setTimeout(() => (awake = false), OVERLAY_MS);
	}
	function toggleFull() {
		if (document.fullscreenElement) {
			document.exitFullscreen().catch(() => undefined);
		} else if (stage?.requestFullscreen) {
			stage.requestFullscreen().catch(() => undefined);
		} else {
			// An iPhone only gives the whole screen to the video itself.
			(
				video as
					| (HTMLVideoElement & { webkitEnterFullscreen?: () => void })
					| null
			)?.webkitEnterFullscreen?.();
		}
	}
	function onkeydown(event: KeyboardEvent) {
		if (
			!playing ||
			event.ctrlKey ||
			event.metaKey ||
			event.altKey ||
			(event.target instanceof Element && event.target.closest("input"))
		) {
			return;
		}
		if (event.key === "f") {
			toggleFull();
		} else if (event.key === "m" && video) {
			video.muted = !video.muted;
		} else if (event.key === "PageUp" || (full && event.key === "ArrowUp")) {
			zap(-1);
		} else if (
			event.key === "PageDown" ||
			(full && event.key === "ArrowDown")
		) {
			zap(1);
		} else {
			return;
		}
		event.preventDefault();
	}

	/** The arrows walk the timetable like a remote does. */
	function walk(event: KeyboardEvent) {
		const cell = event.target instanceof HTMLElement ? event.target : null;
		const row = cell?.closest<HTMLElement>("[data-row]");
		if (full || !(cell && row)) {
			return;
		}
		const cells = [...row.querySelectorAll<HTMLElement>("button[data-cell]")];
		const at = cells.indexOf(cell);
		let next: HTMLElement | undefined;
		if (event.key === "ArrowRight") {
			next = cells[at + 1];
		} else if (event.key === "ArrowLeft") {
			next = cells[at - 1];
		} else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
			const other =
				event.key === "ArrowDown"
					? row.nextElementSibling
					: row.previousElementSibling;
			const x = cell.getBoundingClientRect().left + 4;
			next = [
				...(other?.querySelectorAll<HTMLElement>("button[data-cell]") ?? []),
			].findLast((entry) => entry.getBoundingClientRect().left <= x);
		} else {
			return;
		}
		event.preventDefault();
		next?.focus({ preventScroll: true });
		next?.scrollIntoView({ block: "center", behavior: "smooth" });
	}
</script>

<svelte:window onscroll={measure} onresize={measure} {onkeydown} />
<svelte:document
  onfullscreenchange={() => {
    full = document.fullscreenElement === stage && stage !== null;
    wake();
  }}
/>

{#if !lineup}
  {#if live.failed}
    <EmptyState icon={TvIcon} title={m.smx_unreachable()}>
      {#snippet actions()}
        <Button onclick={() => live.refresh()}>{m.common_try_again()}</Button>
      {/snippet}
    </EmptyState>
  {:else}
    <div class="flex animate-pulse flex-col gap-3" aria-busy="true">
      <div class="mb-6 h-52 rounded-2xl bg-muted/60"></div>
      {#each { length: 8 } as _, index (index)}
        <div class="h-14 rounded-xl bg-muted/50"></div>
      {/each}
    </div>
  {/if}
{:else if lineup.channels.length === 0}
  <EmptyState icon={TvIcon} title={m.smx_tv_empty()} />
{:else}
  <h1 class="sr-only">{m.smx_tv_title()}</h1>

  <!-- What is on, and the channel playing beside it. On a phone the picture
       stays on top while the list moves under it. -->
  <section
    class={cn(
      "mb-6 flex flex-col-reverse gap-5 md:grid md:grid-cols-[1fr_minmax(20rem,34rem)] md:items-end",
      playing &&
        "max-md:sticky max-md:top-[calc(4.25rem+env(safe-area-inset-top))] max-md:z-20 max-md:-mx-6 max-md:mb-3",
    )}
  >
    {#if focus}
      <div class={cn("flex min-w-0 flex-col gap-3", playing && "max-md:hidden")}>
        <div class="flex items-center gap-3">
          <ChannelLogo channel={focus.channel} />
          <span class="truncate font-medium text-muted-foreground"
            >{focus.channel.name}</span
          >
          <button
            type="button"
            aria-label={m.smx_tv_favorite()}
            aria-pressed={live.favorites.includes(focus.channel.id)}
            class="grid size-9 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-foreground/5 hover:text-foreground"
            onclick={() => live.toggleFavorite(focus.channel.id)}
          >
            <StarIcon
              class={cn(
                "size-4.5",
                live.favorites.includes(focus.channel.id) &&
                  "fill-primary text-primary",
              )}
            />
          </button>
        </div>
        <h2 class="line-clamp-2 text-2xl font-bold tracking-tight md:text-4xl">
          {focusShow?.title ?? focus.channel.name}
        </h2>
        {#if focusShow}
          <p class="text-sm text-muted-foreground tabular-nums">
            {time(focusShow.start)} – {time(focusShow.stop)}
          </p>
        {/if}
        <p class="line-clamp-3 min-h-15 max-w-prose text-sm text-muted-foreground">
          {focusShow?.desc ?? ""}
        </p>
        {#if !lineup.playable}
          <p class="text-sm">
            {m.smx_plan_missing()}. <PlanMissingHint missing="owner" />
          </p>
        {:else if playing?.id !== focus.channel.id}
          <Button class="self-start" onclick={() => watch(focus.channel)}>
            <PlayIcon class="fill-current" />{m.smx_tv_watch()}
          </Button>
        {/if}
      </div>
    {/if}

    {#if playing && link}
      <div
        bind:this={stage}
        role="group"
        aria-label={playing.name}
        class={cn(
          "group relative aspect-video w-full overflow-hidden bg-black md:rounded-2xl md:ring-1 md:ring-border",
          full && "rounded-none",
          full && !awake && "cursor-none",
        )}
        onpointermove={wake}
        onpointerdown={wake}
        ondblclick={toggleFull}
      >
        <ChannelVideo src={link} bind:video />
        <div
          class={cn(
            "absolute inset-x-0 bottom-0 bg-linear-to-t from-black/85 to-transparent text-white transition-opacity duration-200 focus-within:opacity-100",
            full ? "px-10 pt-24 pb-8" : "px-4 pt-12 pb-3",
            awake ? "opacity-100" : "opacity-0",
          )}
        >
          <div class="flex items-end gap-2">
            <div class="min-w-0 flex-1">
              <p class={cn("truncate text-white/70", full ? "text-lg" : "text-xs")}>
                {playing.name}
              </p>
              <p
                class={cn(
                  "truncate font-semibold",
                  full ? "text-3xl" : "text-sm",
                )}
              >
                {playingShow?.title ?? playing.name}
              </p>
            </div>
            <button
              type="button"
              aria-label={m.smx_tv_sound()}
              aria-pressed={!muted}
              class="grid size-10 place-items-center rounded-full hover:bg-white/15"
              onclick={() => video && (video.muted = !video.muted)}
            >
              {#if muted}<VolumeXIcon class="size-5" />{:else}<Volume2Icon
                  class="size-5"
                />{/if}
            </button>
            <button
              type="button"
              aria-label={m.smx_tv_fullscreen()}
              class="grid size-10 place-items-center rounded-full hover:bg-white/15"
              onclick={toggleFull}><MaximizeIcon class="size-5" /></button
            >
            {#if !full}
              <button
                type="button"
                aria-label={m.common_close()}
                class="grid size-10 place-items-center rounded-full hover:bg-white/15"
                onclick={() => (playing = null)}><XIcon class="size-5" /></button
              >
            {/if}
          </div>
          {#if playingShow}
            <div class="mt-2 h-1 overflow-hidden rounded-full bg-white/20">
              <div
                class="h-full bg-primary"
                style:width="{progress(playingShow, now) * 100}%"
              ></div>
            </div>
          {/if}
        </div>
      </div>
    {/if}
  </section>

  <div class="mb-3 flex flex-col gap-3 md:flex-row md:items-center">
    <div
      role="group"
      aria-label={m.smx_tv_title()}
      class="no-scrollbar -mx-6 flex min-w-0 flex-1 gap-2 overflow-x-auto px-6 md:mx-0 md:px-0"
    >
      {#each sections as item (item.value)}
        {@const active = !search.trim() && item.value === section}
        <button
          type="button"
          aria-pressed={active}
          class={cn(
            "h-9 shrink-0 rounded-full px-4 text-sm font-medium transition-colors",
            active
              ? "bg-primary text-primary-foreground"
              : "bg-foreground/5 text-muted-foreground hover:text-foreground",
          )}
          onclick={() => {
            chosen = item.value;
            search = "";
            picked = null;
          }}>{item.label}</button
        >
      {/each}
    </div>
    <label class="relative md:w-64">
      <span class="sr-only">{m.smx_tv_search_hint()}</span>
      <SearchIcon
        class="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
      />
      <Input
        type="search"
        bind:value={search}
        placeholder={m.smx_tv_search_hint()}
        class="pl-9"
      />
    </label>
  </div>

  <!-- The hours over the timetable -->
  <div
    class="mb-1 hidden h-8 items-center text-xs text-muted-foreground tabular-nums md:flex"
  >
    <div class="flex w-56 shrink-0 items-center justify-end gap-1 pr-2">
      <button
        type="button"
        aria-label={m.smx_tv_earlier()}
        disabled={shift === 0}
        class="grid size-7 place-items-center rounded-full hover:bg-foreground/5 disabled:opacity-30"
        onclick={() => (shift = Math.max(0, shift - WINDOW / 2))}
        ><ChevronLeftIcon class="size-4" /></button
      >
      <button
        type="button"
        aria-label={m.smx_tv_later()}
        disabled={shift >= FURTHEST}
        class="grid size-7 place-items-center rounded-full hover:bg-foreground/5 disabled:opacity-30"
        onclick={() => (shift += WINDOW / 2)}
        ><ChevronRightIcon class="size-4" /></button
      >
    </div>
    <div class="flex flex-1">
      {#each hours as hour (hour)}
        <span class="flex-1">{time(hour)}</span>
      {/each}
    </div>
  </div>

  {#if channels.length === 0}
    <p class="py-10 text-center text-muted-foreground">{m.smx_tv_nothing()}</p>
  {/if}

  <!-- The arrow keys move between the buttons inside. -->
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div
    bind:this={list}
    onkeydown={walk}
    style:height="{channels.length * ROW}px"
  >
    <div style:transform="translateY({first * ROW}px)">
      {#each shown as channel (channel.id)}
        {@const shows = showsOf(channel)}
        {@const current = showAt(shows, now)}
        {@const next = shows.find(
          (show) => show.start >= (current?.stop ?? now),
        )}
        {@const on = playing?.id === channel.id}
        <div data-row class="flex pb-1" style:height="{ROW}px">
          <!-- Phone: now and next -->
          <button
            type="button"
            aria-current={on ? "true" : undefined}
            class={cn(
              "flex min-w-0 flex-1 items-center gap-3 rounded-xl px-2 text-left md:hidden",
              on && "bg-primary/15",
            )}
            onclick={() => watch(channel)}
          >
            <ChannelLogo {channel} />
            <span class="flex min-w-0 flex-1 flex-col">
              <span class="truncate text-sm font-semibold">{channel.name}</span>
              <span class="truncate text-xs text-muted-foreground"
                >{current?.title ?? m.smx_tv_no_guide()}</span
              >
              {#if current}
                <span class="mt-1 h-0.5 overflow-hidden rounded-full bg-foreground/15"
                  ><span
                    class="block h-full bg-primary"
                    style:width="{progress(current, now) * 100}%"
                  ></span></span
                >
              {/if}
              {#if next}
                <span class="truncate text-[11px] text-muted-foreground/80"
                  >{time(next.start)} · {next.title}</span
                >
              {/if}
            </span>
          </button>

          <!-- Wider screens: the timetable -->
          <button
            type="button"
            data-cell
            aria-current={on ? "true" : undefined}
            class={cn(
              "mr-1 hidden w-55 shrink-0 items-center gap-3 rounded-lg px-2 text-left transition-colors outline-none hover:bg-foreground/5 focus-visible:ring-2 focus-visible:ring-ring md:flex",
              on && "bg-primary/15",
            )}
            onclick={() => watch(channel)}
          >
            <ChannelLogo {channel} />
            <span class="min-w-0">
              <span class="line-clamp-2 text-sm leading-tight font-medium"
                >{channel.name}</span
              >
              {#if channel.quality}
                <span class="text-[10px] font-semibold text-muted-foreground"
                  >{channel.quality}</span
                >
              {/if}
            </span>
          </button>
          <div class="relative hidden flex-1 overflow-hidden md:block">
            {#each guideCells(shows, from, to) as cell (cell.left)}
              {@const airing = cell.show && cell.show === current}
              <button
                type="button"
                data-cell
                class="absolute inset-y-0 pr-1 text-left outline-none focus-visible:z-10 focus-visible:*:ring-2 focus-visible:*:ring-ring"
                style:left="{cell.left}%"
                style:width="{cell.width}%"
                onclick={() => pick(channel, cell.show)}
              >
                <span
                  class={cn(
                    "relative flex h-full flex-col justify-center overflow-hidden rounded-lg px-3 transition-colors ring-inset",
                    airing
                      ? "bg-foreground/12 hover:bg-foreground/18"
                      : "bg-foreground/5 hover:bg-foreground/10",
                    picked?.channel.id === channel.id &&
                      picked.show?.start === cell.show?.start &&
                      cell.show &&
                      "bg-primary/25",
                  )}
                >
                  <span
                    class={cn(
                      "truncate text-sm",
                      airing ? "font-medium" : "text-muted-foreground",
                    )}>{cell.show?.title ?? m.smx_tv_no_guide()}</span
                  >
                  {#if airing && cell.show}
                    <span
                      class="absolute bottom-0 left-0 h-0.5 bg-primary"
                      style:width="{progress(cell.show, now) * 100}%"
                    ></span>
                  {/if}
                </span>
              </button>
            {/each}
          </div>
        </div>
      {/each}
    </div>
  </div>
{/if}
