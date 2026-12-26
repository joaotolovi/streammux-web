import type { ResolvedStream } from "#lib/watch/stream-format.js";

type Described = Pick<ResolvedStream, "description" | "title">;

function said(stream: Described, label: string): string[] {
	const line = `${stream.description ?? ""}\n${stream.title ?? ""}`
		.split("\n")
		.find((one) => one.startsWith(label));
	return (line?.slice(label.length).split(" • ") ?? []).map((one) =>
		one.trim(),
	);
}

/** Reads them from the "Vídeo:" and "Áudio:" lines StreamMux writes about the files it chose. */
export function badgesOf(stream: Described): string[] {
	const picture = said(stream, "Vídeo:");
	const sound = said(stream, "Áudio:");
	const badges: string[] = [];
	if (picture.includes("2160p")) {
		badges.push("4K");
	} else if (picture.includes("1080p") || picture.includes("720p")) {
		badges.push("HD");
	}
	if (picture.includes("DV")) {
		badges.push("Dolby Vision");
	} else if (picture.includes("HDR10+")) {
		badges.push("HDR10+");
	} else if (picture.some((one) => one.startsWith("HDR") || one === "HLG")) {
		badges.push("HDR");
	}
	const channels = sound.find((one) => one === "7.1" || one === "5.1");
	if (sound.includes("Atmos")) {
		badges.push("Dolby Atmos");
	} else if (channels) {
		badges.push(channels);
	}
	return badges;
}

/** "Português (+1)", "한국어", "Original". */
function voiceOf(stream: Described): string | null {
	return (
		said(stream, "Áudio:")[0]
			?.replace(/\(\+\d+\)/, "")
			.trim() || null
	);
}

const LANGUAGES =
	"en pt es fr de it ja ko zh hi ru ar tr pl nl sv da no fi cs sk hu ro el he th vi id ms uk bg hr sr ta te ml kn bn mr pa ur fa ca gl eu".split(
		" ",
	);
const HOMES: Record<string, string[]> = {
	pt: ["BR", "PT", "Brazil", "Brasil", "Portugal"],
	es: "ES MX AR CO CL PE VE UY Spain España Mexico México Argentina Colombia Chile Peru Venezuela Uruguay".split(
		" ",
	),
	en: [
		..."US GB UK CA AU NZ IE USA Canada Australia Ireland".split(" "),
		"United States",
		"United States of America",
		"United Kingdom",
		"New Zealand",
	],
	fr: "FR BE CA CH France Belgium Canada Switzerland".split(" "),
	de: "DE AT CH Germany Deutschland Austria Switzerland".split(" "),
};

function codeOf(name: string): string | null {
	const bare = name.split(" (")[0].trim().toLowerCase();
	const named = (code: string, reader: string) =>
		new Intl.DisplayNames([reader], { type: "language" })
			.of(code)
			?.toLowerCase();
	return (
		LANGUAGES.find(
			(code) =>
				code === bare ||
				named(code, "en") === bare ||
				named(code, code) === bare,
		) ??
		{ "español latino": "es", 繁體中文: "zh" }[bare] ??
		null
	);
}

/** Only when it is known where the title comes from; "dubbed" is never a guess. */
function isForeign(
	spoken: string,
	from: { language?: string | null; country?: string | null },
): boolean {
	if (from.language?.trim()) {
		return (
			(codeOf(from.language) ?? from.language.trim().slice(0, 2)) !== spoken
		);
	}
	const countries = (from.country ?? "")
		.split(/[,/|]/)
		.map((one) => one.trim().toLowerCase())
		.filter(Boolean);
	const home = HOMES[spoken]?.map((one) => one.toLowerCase());
	return (
		countries.length > 0 &&
		home !== undefined &&
		!countries.some((one) => home.includes(one))
	);
}

/** The language the stream is spoken in, in the words of the reader. */
export function spokenIn(
	stream: Described,
	reader: string,
	from: { language?: string | null; country?: string | null },
	words: { dubbed: string; original: string },
): string | null {
	const voice = voiceOf(stream);
	if (!voice) {
		return null;
	}
	if (voice === "Original") {
		return words.original;
	}
	const code = codeOf(voice);
	if (!code) {
		return voice;
	}
	if (reader.split("-")[0] === code && isForeign(code, from)) {
		return words.dubbed;
	}
	const name =
		new Intl.DisplayNames([reader], { type: "language" }).of(code) ?? voice;
	return name.charAt(0).toLocaleUpperCase(reader) + name.slice(1);
}
