<script lang="ts">
	import { m } from "#lib/i18n/index.js";
	import type { PlanMissing } from "./answer.ts";
	import { PLAN_URL } from "./site.ts";

	let { missing }: { missing: NonNullable<PlanMissing> } = $props();
</script>

{#if missing === "managed"}
  {m.smx_plan_missing_managed()}
{:else}
  <a
    href={PLAN_URL}
    target="_blank"
    rel="noopener noreferrer"
    class="underline underline-offset-4">{m.smx_plan_missing_hint()}</a
  >
{/if}
