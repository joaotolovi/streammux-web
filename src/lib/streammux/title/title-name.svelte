<script lang="ts">
	import { setTitle } from "./set-title.ts";

	let { title, tag }: { title: string; tag: "h1" | "h2" } = $props();

	const SIZES = [1, 0.8, 0.65];
	let room = $state(0);
	let heading = $state<HTMLElement>();
	const set = $derived.by(() => {
		const pen =
			room && heading && document.createElement("canvas").getContext("2d");
		if (!(pen && heading)) {
			return { name: title, size: 0, rest: null };
		}
		const { fontFamily, fontWeight } = getComputedStyle(heading);
		const largest = window.matchMedia("(min-width: 1024px)").matches ? 60 : 36;
		return setTitle(title, (text, size) => {
			pen.font = `${fontWeight} ${largest * SIZES[size]}px ${fontFamily}`;
			return Math.ceil(pen.measureText(text).width / room);
		});
	});
</script>

<div bind:clientWidth={room} class="w-full">
	<svelte:element
		this={tag}
		bind:this={heading}
		class="font-bold tracking-tight text-balance text-[calc(2.25rem*var(--size))] leading-[1.1] drop-shadow-md lg:text-[calc(3.75rem*var(--size))]"
		style={`--size: ${SIZES[set.size]}`}
	>
		{set.name}
		{#if set.rest}
			<span
				class="mt-1 block text-xl font-semibold tracking-normal text-foreground/80 lg:text-2xl"
				>{set.rest}</span
			>
		{/if}
	</svelte:element>
</div>
