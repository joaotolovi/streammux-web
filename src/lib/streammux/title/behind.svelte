<script lang="ts">
	import Volume2Icon from "@lucide/svelte/icons/volume-2";
	import VolumeOffIcon from "@lucide/svelte/icons/volume-off";
	import { m } from "#lib/i18n/index.js";

	let {
		film = null,
		trailers = [],
		showing = $bindable(false),
		onFilmFailed,
	}: {
		film?: string | null;
		/** YouTube videos, best first: some may not play outside of it. */
		trailers?: string[];
		showing?: boolean;
		onFilmFailed: () => void;
	} = $props();

	const YOUTUBE = "https://www.youtube-nocookie.com";
	// YouTube writes the name over the first moments of a video.
	const NAME_GONE_MS = 1200;

	let muted = $state(true);
	let video = $state<HTMLVideoElement>();
	let frame = $state<HTMLIFrameElement>();
	let at = $state(0);
	const trailer = $derived(film ? null : (trailers[at] ?? null));
	const embed = $derived(
		trailer &&
			`${YOUTUBE}/embed/${trailer}?${new URLSearchParams({
				autoplay: "1",
				mute: "1",
				controls: "0",
				disablekb: "1",
				fs: "0",
				iv_load_policy: "3",
				playsinline: "1",
				rel: "0",
				enablejsapi: "1",
				origin: location.origin,
			})}`,
	);

	function tell(func: string) {
		frame?.contentWindow?.postMessage(
			JSON.stringify({ event: "command", func, args: [] }),
			YOUTUBE,
		);
	}

	$effect(() => {
		if (!embed) {
			return;
		}
		let named: ReturnType<typeof setTimeout> | undefined;
		const next = () => {
			showing = false;
			at += 1;
		};
		const hear = (event: MessageEvent) => {
			if (event.source !== frame?.contentWindow) {
				return;
			}
			let said: { event?: string; info?: unknown };
			try {
				said = JSON.parse(event.data);
			} catch {
				return;
			}
			if (said.event === "onError") {
				next();
				return;
			}
			const state =
				said.event === "onStateChange"
					? said.info
					: (said.info as { playerState?: number } | null)?.playerState;
			if (state === 1) {
				named ??= setTimeout(() => (showing = true), NAME_GONE_MS);
			} else if (state === 0) {
				clearTimeout(named);
				at = trailers.length; // it ended: the picture is back
				showing = false;
			}
		};
		// It only speaks to a page that says it listens, and not before it is there.
		const listen = setInterval(
			() =>
				frame?.contentWindow?.postMessage(
					JSON.stringify({ event: "listening", id: 1 }),
					YOUTUBE,
				),
			300,
		);
		window.addEventListener("message", hear);
		return () => {
			clearInterval(listen);
			clearTimeout(named);
			window.removeEventListener("message", hear);
			showing = false;
		};
	});

	/** A browser that takes the sound but not the picture of a film shows nothing. */
	function filmPlays() {
		if (video?.videoWidth) {
			showing = true;
		} else {
			onFilmFailed();
		}
	}

	function toggleSound() {
		muted = !muted;
		tell(muted ? "mute" : "unMute");
	}
</script>

<div
	class={`absolute inset-0 overflow-hidden transition-opacity duration-700 ${showing ? "opacity-100" : "opacity-0"}`}
	aria-hidden="true"
>
	{#if film}
		<!-- svelte-ignore a11y_media_has_caption -->
		<video
			bind:this={video}
			src={film}
			{muted}
			autoplay
			playsinline
			disablepictureinpicture
			class="size-full scale-105 object-cover"
			onplaying={filmPlays}
			onended={() => (showing = false)}
			onerror={onFilmFailed}
		></video>
	{:else if embed}
		{#key trailer}
			<!-- Larger than the header, so that its black bars and what YouTube writes on it stay outside. -->
			<iframe
				bind:this={frame}
				src={embed}
				title=""
				tabindex="-1"
				allow="autoplay; encrypted-media"
				referrerpolicy="strict-origin-when-cross-origin"
				class="pointer-events-none absolute top-1/2 left-1/2 aspect-video h-[135%] min-w-[135%] -translate-1/2"
			></iframe>
		{/key}
	{/if}
</div>

{#if showing}
	<button
		type="button"
		onclick={toggleSound}
		aria-label={muted ? m.player_unmute() : m.player_mute()}
		class="absolute top-20 right-6 z-10 flex size-10 items-center justify-center rounded-full bg-background/50 text-foreground ring-1 ring-border backdrop-blur-md transition hover:bg-background/80"
	>
		{#if muted}
			<VolumeOffIcon class="size-4" />
		{:else}
			<Volume2Icon class="size-4" />
		{/if}
	</button>
{/if}
