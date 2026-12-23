<script lang="ts">
	import type Hls from "hls.js";
	import { Spinner } from "#lib/components/ui/spinner/index.js";
	import { m } from "#lib/i18n/index.js";

	let {
		src,
		video = $bindable(null),
	}: { src: string; video?: HTMLVideoElement | null } = $props();

	// Quick presses of next only open the channel one stops at.
	const SETTLE_MS = 300;
	const RETRIES = 3;

	let opening = $state(true);
	let down = $state(false);

	$effect(() => {
		const link = src;
		const el = video;
		if (!el) {
			return;
		}
		opening = true;
		down = false;
		let gone = false;
		let failures = 0;
		let hls: Hls | null = null;
		let timer: ReturnType<typeof setTimeout>;

		const play = () => {
			el.play().catch((error: unknown) => {
				// A browser that wants a touch before sound still shows the picture.
				if ((error as DOMException)?.name === "NotAllowedError" && !gone) {
					el.muted = true;
					el.play().catch(() => undefined);
				}
			});
		};
		const again = () => {
			hls?.destroy();
			hls = null;
			clearTimeout(timer);
			if (gone) {
				return;
			}
			failures += 1;
			if (failures > RETRIES) {
				down = true;
				opening = false;
				return;
			}
			opening = true;
			timer = setTimeout(open, 1000 * failures);
		};
		const open = async () => {
			const { default: HlsClass } = await import("hls.js");
			if (gone) {
				return;
			}
			if (!HlsClass.isSupported()) {
				el.src = link;
				play();
				return;
			}
			hls = new HlsClass({
				maxBufferLength: 20,
				backBufferLength: 30,
				liveSyncDurationCount: 2,
				liveMaxLatencyDurationCount: 8,
				manifestLoadingTimeOut: 40_000,
				manifestLoadingMaxRetry: 0,
			});
			hls.on(HlsClass.Events.ERROR, (_event, data) => {
				if (data.fatal) {
					again();
				}
			});
			hls.on(HlsClass.Events.MANIFEST_PARSED, play);
			hls.loadSource(link);
			hls.attachMedia(el);
		};
		const playing = () => {
			opening = false;
			failures = 0;
		};
		const waiting = () => {
			opening = true;
		};
		// hls.js reports its own errors; this is Safari playing the link itself.
		const broken = () => {
			if (!hls && el.getAttribute("src")) {
				again();
			}
		};
		el.addEventListener("playing", playing);
		el.addEventListener("waiting", waiting);
		el.addEventListener("error", broken);
		timer = setTimeout(open, SETTLE_MS);
		return () => {
			gone = true;
			clearTimeout(timer);
			el.removeEventListener("playing", playing);
			el.removeEventListener("waiting", waiting);
			el.removeEventListener("error", broken);
			hls?.destroy();
			el.removeAttribute("src");
			el.load();
		};
	});
</script>

<!-- Live channels carry no caption files. -->
<!-- svelte-ignore a11y_media_has_caption -->
<video bind:this={video} playsinline class="size-full bg-black object-contain"
></video>
{#if opening}
  <div class="pointer-events-none absolute inset-0 grid place-items-center">
    <Spinner class="size-8 text-white" />
  </div>
{:else if down}
  <p
    role="alert"
    class="absolute inset-0 grid place-items-center px-6 text-center text-sm text-white"
  >
    {m.smx_tv_down()}
  </p>
{/if}
