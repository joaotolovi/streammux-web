<script lang="ts">
	import { getLocale, m } from "#lib/i18n/index.js";
	import type { ResolvedStream } from "#lib/watch/stream-format.js";
	import { badgesOf, spokenIn } from "./badges.ts";

	let {
		stream,
		country = null,
	}: { stream: ResolvedStream; country?: string | null } = $props();

	const badges = $derived([
		spokenIn(
			stream,
			getLocale(),
			{ country },
			{ dubbed: m.smx_dubbed(), original: m.smx_original_audio() },
		),
		...badgesOf(stream),
	]);
</script>

<!-- What Play would open, under it: the language it is spoken in first. -->
<ul class="flex basis-full flex-wrap gap-1.5 pt-1">
	{#each badges.filter((one) => one !== null) as badge (badge)}
		<li
			class="rounded-[5px] border border-foreground/30 px-1.5 py-px text-[11px] leading-4 font-semibold text-foreground/80"
		>
			{badge}
		</li>
	{/each}
</ul>
