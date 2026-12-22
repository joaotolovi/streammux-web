<script lang="ts">
	import Brand from "#lib/streammux/brand.svelte";
	import { forgetLocalData } from "#lib/sync/local-data.js";

	let { children } = $props();

	// Reaching any auth screen means there is no valid session (the load
	// redirects anyone who has one), so this is where every way of losing one
	// converges: sign-out, an expired refresh token, an eviction by the
	// instance lock. Clearing cookies leaves the IndexedDB mirror and the
	// unflushed write queue behind for whoever signs in next; this is what
	// takes them.
	$effect(() => {
		void forgetLocalData();
	});
</script>

<!--
	The auth screens sit outside the profile-gated app, so there's no stored theme
	to seed from : pin them to the dark palette and StreamMux's own violet.
-->
<div
  class="dark flex min-h-svh w-full flex-col items-center justify-center bg-background px-6 py-12 text-foreground"
  data-accent="violet"
  data-auth-screen
>
  <main class="flex w-full max-w-sm flex-col gap-10">
    <Brand class="text-base" />
    {@render children()}
  </main>
</div>
