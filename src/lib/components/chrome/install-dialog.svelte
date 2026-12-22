<script lang="ts">
	import { Button } from "#lib/components/ui/button/index.js";
	import * as Dialog from "#lib/components/ui/dialog/index.js";
	import { m } from "#lib/i18n/index.js";
	import { APPS_URL } from "#lib/streammux/site.js";
	import { installPrompt } from "./install-prompt.svelte.ts";

	let { open = $bindable(false) }: { open?: boolean } = $props();

	// No offer to make (Safari, Firefox, or Chromium holding it back): say how.
	let webHelp = $state<string | null>(null);
	$effect(() => {
		if (open) {
			webHelp = null;
		}
	});

	function installWebApp() {
		if (installPrompt.available) {
			installPrompt.show();
			open = false;
			return;
		}
		const safari = /^((?!chrome|chromium|edg|firefox).)*safari/i.test(
			navigator.userAgent,
		);
		webHelp = safari
			? m.shell_install_web_safari()
			: m.shell_install_web_manual();
	}
</script>

<Dialog.Root bind:open>
  <Dialog.Content class="sm:max-w-md">
    <Dialog.Header>
      <Dialog.Title>{m.shell_install_title()}</Dialog.Title>
      <Dialog.Description aria-live="polite"
        >{webHelp ?? m.shell_install_web_description()}</Dialog.Description
      >
    </Dialog.Header>
    <Dialog.Footer>
      <Button
        variant="outline"
        href={APPS_URL}
        target="_blank"
        rel="noopener noreferrer">{m.smx_get_the_apps()}</Button
      >
      <Button onclick={installWebApp}>{m.shell_install_web_title()}</Button>
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>
