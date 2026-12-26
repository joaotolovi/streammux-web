<script lang="ts">
	import CheckIcon from "@lucide/svelte/icons/check";
	import * as Select from "#lib/components/ui/select/index.js";
	import { Switch } from "#lib/components/ui/switch/index.js";
	import { pageTitle } from "#lib/core/title.svelte.js";
	import { getLocale, m } from "#lib/i18n/index.js";
	import { languageKey } from "#lib/player/audio-language.js";
	import SettingsChoice from "#lib/settings/components/settings-choice.svelte";
	import SettingsGroup from "#lib/settings/components/settings-group.svelte";
	import SettingsRow from "#lib/settings/components/settings-row.svelte";
	import { getSettingsUpdate } from "#lib/settings/save-context.js";
	import { theme } from "#lib/settings/theme.svelte.js";
	import {
		BEHIND_TITLE,
		SUBTITLE_COLORS,
		type UiSettings,
		UP_NEXT_SECONDS,
	} from "#lib/settings/ui-settings.js";
	import { cn } from "#lib/utils.js";
	import { page } from "$app/state";

	const update = getSettingsUpdate();

	pageTitle.set(m.settings_section_playback());

	const subtitleSizes: Array<{
		value: UiSettings["subtitleSize"];
		label: string;
	}> = [
		{ value: "small", label: m.subtitle_size_small() },
		{ value: "medium", label: m.subtitle_size_medium() },
		{ value: "large", label: m.subtitle_size_large() },
	];

	const subtitleColors = SUBTITLE_COLORS;
	const behindLabels: Record<UiSettings["behindTitle"], string> = {
		trailer: m.smx_behind_trailer(),
		film: m.smx_behind_film(),
		nothing: m.smx_behind_nothing(),
	};

	// Stored as ISO 639-2 codes, named in the viewer's locale by `Intl` (from
	// the matching ISO 639-1 code). Capitalised: fr / es name them lowercase.
	const locale = getLocale();
	const languageNames = new Intl.DisplayNames([locale], { type: "language" });
	const capitalise = (text: string) =>
		text.charAt(0).toLocaleUpperCase(locale) + text.slice(1);
	const languages: Array<{ value: string; label: string }> = (
		[
			["eng", "en"],
			["spa", "es"],
			["fre", "fr"],
			["ger", "de"],
			["por", "pt"],
			["ita", "it"],
			["dut", "nl"],
			["rus", "ru"],
			["jpn", "ja"],
			["kor", "ko"],
			["chi", "zh"],
			["ara", "ar"],
		] as const
	).map(([value, iso]) => ({
		value,
		label: capitalise(languageNames.of(iso) ?? value),
	}));
	const subtitleLanguages = [
		{ value: "", label: m.settings_subtitles_off() },
		...languages,
	];

	// What the Nuvio mobile app has for this profile : read, never written.
	const appAudio = $derived(
		(page.data.appAudio?.preferred as string | null | undefined) ?? null,
	);
	function audioChoiceLabel(code: string): string {
		if (code === "default") {
			return m.settings_audio_language_default();
		}
		if (code === "device") {
			return m.settings_audio_language_device();
		}
		if (code === "original") {
			return m.settings_audio_language_original();
		}
		const key = languageKey(code);
		return (
			languages.find((entry) => languageKey(entry.value) === key)?.label ??
			capitalise((key && languageNames.of(key)) || code)
		);
	}
	const audioLanguages = $derived([
		{
			value: "",
			label: appAudio
				? m.settings_audio_language_app_value({
						language: audioChoiceLabel(appAudio),
					})
				: m.settings_audio_language_app(),
		},
		{ value: "default", label: m.settings_audio_language_default() },
		{ value: "device", label: m.settings_audio_language_device() },
		...languages,
	]);
	const audioLabel = $derived(
		audioLanguages.find((entry) => entry.value === theme.current.audioLanguage)
			?.label ?? audioChoiceLabel(theme.current.audioLanguage),
	);

	const languageLabel = (code: string) =>
		subtitleLanguages.find((l) => l.value === code)?.label ??
		m.settings_subtitles_off();
</script>

<div class="flex flex-col gap-8">
  <SettingsGroup title={m.settings_group_player()}>
    <SettingsRow label={m.smx_behind()} labelId="behind-label" hint={m.smx_behind_sub()}>
      <Select.Root
        type="single"
        value={theme.current.behindTitle}
        onValueChange={(value) =>
          update({ behindTitle: value as UiSettings["behindTitle"] })}
      >
        <Select.Trigger aria-labelledby="behind-label" class="w-full">
          {behindLabels[theme.current.behindTitle]}
        </Select.Trigger>
        <Select.Content>
          {#each BEHIND_TITLE as option (option)}
            <Select.Item value={option} label={behindLabels[option]}
              >{behindLabels[option]}</Select.Item
            >
          {/each}
        </Select.Content>
      </Select.Root>
    </SettingsRow>
    <SettingsRow inline label={m.settings_autoplay()} hint={m.settings_autoplay_hint()}>
      <Switch
        checked={theme.current.autoPlayNext}
        onCheckedChange={(value) => update({ autoPlayNext: value })}
      />
    </SettingsRow>
    <SettingsRow
      label={m.settings_up_next_delay()}
      labelId="up-next-delay-label"
      hint={m.settings_up_next_delay_hint()}
    >
      <Select.Root
        type="single"
        value={String(theme.current.upNextSeconds)}
        disabled={!theme.current.autoPlayNext}
        onValueChange={(value) =>
          update({ upNextSeconds: Number(value) as UiSettings["upNextSeconds"] })}
      >
        <Select.Trigger aria-labelledby="up-next-delay-label" class="w-full">
          {m.settings_up_next_seconds({ seconds: theme.current.upNextSeconds })}
        </Select.Trigger>
        <Select.Content>
          {#each UP_NEXT_SECONDS as option (option)}
            {@const label = m.settings_up_next_seconds({ seconds: option })}
            <Select.Item value={String(option)} {label}>{label}</Select.Item>
          {/each}
        </Select.Content>
      </Select.Root>
    </SettingsRow>
    <SettingsRow
      inline
      label={m.settings_auto_skip()}
      hint={m.settings_auto_skip_hint()}
    >
      <Switch
        checked={theme.current.autoSkipSegments}
        onCheckedChange={(value) => update({ autoSkipSegments: value })}
      />
    </SettingsRow>
    <SettingsRow
      inline
      label={m.settings_touch_gestures()}
      hint={m.settings_touch_gestures_hint()}
    >
      <Switch
        checked={theme.current.touchGestures}
        onCheckedChange={(value) => update({ touchGestures: value })}
      />
    </SettingsRow>
  </SettingsGroup>

  <SettingsGroup title={m.settings_group_audio_subtitles()}>
    <SettingsRow
      label={m.settings_audio_language()}
      labelId="audio-lang-label"
      hint={m.settings_audio_language_hint()}
    >
      <Select.Root type="single" value={theme.current.audioLanguage} onValueChange={(v) => update({ audioLanguage: v })}>
        <Select.Trigger aria-labelledby="audio-lang-label" class="w-full">
          {audioLabel}
        </Select.Trigger>
        <Select.Content>
          {#each audioLanguages as option (option.value)}
            <Select.Item value={option.value} label={option.label}>
              {option.label}
            </Select.Item>
          {/each}
        </Select.Content>
      </Select.Root>
    </SettingsRow>
    <SettingsRow
      label={m.settings_subtitle_language()}
      labelId="sub-lang-label"
      hint={m.settings_subtitle_language_hint()}
    >
      <Select.Root type="single" value={theme.current.subtitleLanguage} onValueChange={(v) => update({ subtitleLanguage: v })}>
        <Select.Trigger aria-labelledby="sub-lang-label" class="w-full">
          {languageLabel(theme.current.subtitleLanguage)}
        </Select.Trigger>
        <Select.Content>
          {#each subtitleLanguages as option (option.value)}
            <Select.Item value={option.value} label={option.label}>
              {option.label}
            </Select.Item>
          {/each}
        </Select.Content>
      </Select.Root>
    </SettingsRow>
    <SettingsRow label={m.settings_subtitle_size()} labelId="sub-size-label">
      <SettingsChoice
        labelledby="sub-size-label"
        options={subtitleSizes}
        value={theme.current.subtitleSize}
        onSelect={(subtitleSize) => update({ subtitleSize })}
      />
    </SettingsRow>
    <SettingsRow label={m.settings_subtitle_colour()}>
      <div class="flex flex-wrap gap-3">
        {#each subtitleColors as color (color)}
          <button
            type="button"
            aria-label={m.subtitle_colour({ color })}
            aria-pressed={theme.current.subtitleColor === color}
            onclick={() => update({ subtitleColor: color })}
            class={cn(
              // The inner hairline keeps the white swatch visible on a white panel.
              "flex size-9 items-center justify-center rounded-full shadow-[inset_0_0_0_1px_rgb(0_0_0/0.15)] ring-2 ring-offset-2 ring-offset-background transition",
              theme.current.subtitleColor === color
                ? "ring-foreground"
                : "ring-transparent",
            )}
            style={`background-color: ${color}`}
          >
            {#if theme.current.subtitleColor === color}
              <CheckIcon class="size-4 text-black/70" />
            {/if}
          </button>
        {/each}
      </div>
    </SettingsRow>
    <SettingsRow
      inline
      label={m.settings_subtitle_background()}
      hint={m.settings_subtitle_background_hint()}
    >
      <Switch
        checked={theme.current.subtitleBackground}
        onCheckedChange={(value) => update({ subtitleBackground: value })}
      />
    </SettingsRow>
    <SettingsRow
      inline
      label={m.settings_subtitle_outline()}
      hint={m.settings_subtitle_outline_hint()}
    >
      <Switch
        checked={theme.current.subtitleOutline}
        onCheckedChange={(value) => update({ subtitleOutline: value })}
      />
    </SettingsRow>
  </SettingsGroup>
</div>
