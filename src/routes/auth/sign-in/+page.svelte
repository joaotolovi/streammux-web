<script lang="ts">
	import AlertCircleIcon from "@lucide/svelte/icons/alert-circle";
	import EyeIcon from "@lucide/svelte/icons/eye";
	import EyeOffIcon from "@lucide/svelte/icons/eye-off";
	import * as Alert from "#lib/components/ui/alert/index.js";
	import { Button } from "#lib/components/ui/button/index.js";
	import * as Card from "#lib/components/ui/card/index.js";
	import * as Field from "#lib/components/ui/field/index.js";
	import { Input } from "#lib/components/ui/input/index.js";
	import { Spinner } from "#lib/components/ui/spinner/index.js";
	import { pageTitle } from "#lib/core/title.svelte.js";
	import { m } from "#lib/i18n/index.js";
	import { SIGN_UP_URL } from "#lib/streammux/site.js";
	import { page } from "$app/state";
	import { signIn } from "../auth.remote.ts";

	pageTitle.set(m.auth_sign_in());

	let showPassword = $state(false);

	const redirectTo = $derived(page.url.searchParams.get("redirectTo") ?? "/");
	const formIssue = $derived(signIn.fields.issues()?.[0]?.message);
	const emailIssue = $derived(signIn.fields.email.issues()?.[0]?.message);
	const passwordIssue = $derived(signIn.fields.password.issues()?.[0]?.message);
</script>

<Card.Root
	class="gap-8 bg-transparent py-0 shadow-none ring-0 inset-shadow-none backdrop-blur-none *:px-0"
>
	<Card.Header>
		<Card.Title class="text-3xl font-semibold tracking-tight">{m.auth_sign_in()}</Card.Title>
		<Card.Description
			>{m.smx_sign_in_description()}</Card.Description
		>
	</Card.Header>
	<Card.Content>
		<form {...signIn}>
			<Field.FieldGroup>
				{#if formIssue}
					<Alert.Root variant="destructive">
						<AlertCircleIcon />
						<Alert.Description>{formIssue}</Alert.Description>
					</Alert.Root>
				{/if}

				<Field.Field data-invalid={emailIssue ? true : undefined}>
					<Field.FieldLabel for="email">{m.common_email()}</Field.FieldLabel>
					<Input
						id="email"
						{...signIn.fields.email.as('email')}
						autocomplete="email"
						placeholder="you@example.com"
					/>
					{#if emailIssue}
						<Field.FieldError>{emailIssue}</Field.FieldError>
					{/if}
				</Field.Field>

				<Field.Field data-invalid={passwordIssue ? true : undefined}>
					<div class="flex items-center justify-between">
						<Field.FieldLabel for="password">{m.auth_password()}</Field.FieldLabel>
					</div>
					<div class="relative">
						<Input
							id="password"
							{...signIn.fields.password.as(showPassword ? 'text' : 'password')}
							autocomplete="current-password"
							class="pr-10"
						/>
						<button
							type="button"
							aria-label={showPassword ? m.auth_hide_password() : m.auth_show_password()}
							onclick={() => (showPassword = !showPassword)}
							class="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-muted-foreground hover:text-foreground"
						>
							{#if showPassword}<EyeOffIcon class="size-4" />{:else}<EyeIcon class="size-4" />{/if}
						</button>
					</div>
					{#if passwordIssue}
						<Field.FieldError>{passwordIssue}</Field.FieldError>
					{/if}
				</Field.Field>

				<input {...signIn.fields.redirectTo.as('hidden', redirectTo)}>


				<Field.Field>
					<Button type="submit" class="h-11 rounded-md bg-white text-black hover:bg-white/90 dark:hover:bg-white/90" disabled={signIn.pending > 0}>
						{#if signIn.pending > 0}
							<Spinner data-icon="inline-start" />
						{/if}
						{m.auth_sign_in()}
					</Button>
				</Field.Field>
			</Field.FieldGroup>
		</form>
	</Card.Content>
	<Card.Footer class="px-0">
		<p class="text-sm text-muted-foreground">
			{m.smx_no_account()}
			<a class="text-foreground underline underline-offset-4" href={SIGN_UP_URL}
				>{m.auth_create_an_account()}</a
			>
		</p>
	</Card.Footer>
</Card.Root>
