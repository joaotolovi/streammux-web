<script lang="ts">
	import { cn } from "#lib/utils.js";

	let { class: className = "" }: { class?: string } = $props();
</script>

<!-- The mark beside the mono wordmark, as on streammux.stream. -->
<span class={cn("flex items-center gap-2 font-mono text-sm font-semibold tracking-[0.12em]", className)}>
	<img src="/logo.webp" alt="" width={24} height={24} class="size-[1.75em] object-contain" />
	STREAMMUX
</span>
