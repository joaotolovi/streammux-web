<script lang="ts">
	import { cn } from "#lib/utils.js";
	import type { LiveChannel } from "./lineup.ts";

	let { channel, class: className }: { channel: LiveChannel; class?: string } =
		$props();

	let broken = $state<string | null>(null);
	const initials = $derived(
		channel.name
			.split(" ")
			.slice(0, 2)
			.map((word) => word[0]?.toUpperCase() ?? "")
			.join(""),
	);
	// A secure page may not load a picture from an address without https.
	const picture = $derived(
		channel.logo?.startsWith("http://")
			? `/live/logo?u=${encodeURIComponent(channel.logo)}`
			: channel.logo,
	);
</script>

<span
  class={cn(
    "grid h-11 w-16 shrink-0 place-items-center overflow-hidden rounded-lg bg-zinc-800 p-1.5 text-sm font-semibold text-zinc-300",
    className,
  )}
>
  {#if picture && broken !== picture}
    <img
      src={picture}
      alt=""
      loading="lazy"
      decoding="async"
      referrerpolicy="no-referrer"
      class="max-h-full max-w-full object-contain"
      onerror={() => (broken = picture ?? null)}
    />
  {:else}
    {initials}
  {/if}
</span>
