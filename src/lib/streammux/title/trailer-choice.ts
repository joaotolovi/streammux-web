import type { Tongue } from "./tongue.ts";

/** A video that may be the trailer of a title. */
export interface Clip {
	id: string;
	title: string;
	seconds: number;
	/** From a channel YouTube has verified. */
	verified: boolean;
	channel: string;
	/** The year it was put there, give or take one. */
	published: number | null;
}

/** What the title is called: for the reader, best first, and elsewhere. `rivals` are the years of others called the same. */
export interface Named {
	own: string[];
	elsewhere: string[];
	rivals: number[];
	year: number | null;
	series: boolean;
}

/**
 * In the order they are wanted. HOME says nothing of its language, but was published for the reader's country:
 * when it is not dubbed, the subtitles are in the picture.
 */
const VOICES = ["dubbed", "teaser", "subtitled", "home", "fan", "unsaid"];
type Voice = (typeof VOICES)[number];
interface Pick {
	clip: Clip;
	voice: Voice;
	season: number;
	stray: boolean;
}

const TRAILER = "trailers?|teaser|bandes?|annonce";
const ORDINALS =
	"[2-9]|ii|iii|iv|vi?|dois|duas|tres|quatro|dos|cuatro|deuxieme|deux|trois|zwei|drei|due|two|three";
const PART =
	"parte?|part|teil|partie|capitulo|chapter|chapitre|kapitel|capitolo|vol|volume";
const SEASON = "temporada|season|saison|staffel|stagione";

const aTrailer = new RegExp(`\\b(?:${TRAILER})\\b`);
const aFullTrailer = /\b(?:trailers?|bandes?|annonce)\b/;
const notATrailer = new RegExp(
	"\\b(?:acessibilidade|audiodescri\\w+|libras|chamada|react\\w*|reacao|reagindo|analise|analisando|explic\\w+|cenas?|clips?|review|critica|vale a pena|concept|" +
		"conceito|fan ?made|parodia|jogo|game|gameplay|bastidores|easter eggs|detalhes|filme completo|final alternativo|" +
		"trilha|menu|compara\\w+|versus|vs|escena|scene|critique|kritik|recensione|honest|soundtrack|ost)\\b",
);
const sequel = new RegExp(`^[|: ]*(?:(?:${PART}) )?(?:${ORDINALS})(?= |$)`);
const anotherPart = new RegExp(`(?:${PART}) ?0?(?:${ORDINALS})\\b`, "g");
const firstPart = new RegExp(
	`^[|: ]*(?:${PART}) (?:1|i|um|uno|one|un|eins)(?= |$)`,
);
/** Words that may come right after the name. Any other makes it the start of a longer name. */
const afterName = new RegExp(
	`^(?:${TRAILER}|oficial|official|officiel(?:le)?|offizieller|ufficiale|final|finale|novo|nuevo|primeiro|segundo|dub\\w*|` +
		"doblad\\w|legendad\\w|subtitulad\\w|leg|hd|full|uhd|4k|8k|imax|films?|filme|pelicula|movie|der|le|il|la|o|em|en|in|no|de|" +
		`series?|${SEASON}|deutsch|german|ita|italiano|vf|vost\\w*|espanol|latino|castellano|portugues|brasileiro|brasil|` +
		"main|theatrical|classic|original|english|" +
		"netflix|apple|hbo|max|prime|disney|(?:19|20)\\d\\d|\\d+[ao]|s0?\\d{1,2}|1080p|2160p|kino)$",
);
const beforeName = new RegExp(
	`^(?:(?:${TRAILER}|oficial|official|novo|nuevo|dublad[oa]|doblad[oa]|exklusiv|do|da|de|del|filme|film|serie|hd|4k|la|le)[ |:]*)+$`,
);
const seasonNumber = new RegExp(
	`(?:${SEASON}) 0?(\\d{1,2})\\b|\\bs0?(\\d{1,2})\\b|\\b(\\d{1,2}) ?(?:a|o|e|er|eme|th|nd|rd)? (?:${SEASON})`,
);
const laterSeason = new RegExp(
	`\\b(?:segunda|terceira|quarta|quinta|ultima|final|tercera|cuarta|seconda|terza) (?:${SEASON})|(?:${SEASON}) (?:final|finale)`,
);
const years = /\b(?:19[2-9]\d|20[0-3]\d)\b/g;
const NUMBERS = [
	["i", "um", "uno", "one", "un", "eins", "primeira"],
	["ii", "dois", "dos", "deuxieme", "deux", "zwei", "due", "two"],
	["iii", "tres", "trois", "drei", "three"],
	["iv", "quatro", "cuatro", "four"],
];
const numbered = new RegExp(
	`\\b(${PART}) (${NUMBERS.flat().join("|")})(?= |$)`,
	"g",
);

/** Lower case without accents, with `|` where the title is parted and `:` kept. */
function plain(text: string): string {
	return text
		.toLowerCase()
		.normalize("NFKD")
		.replace(/\p{M}+/gu, "")
		.replace(/['’]/g, "")
		.replace(/(dublad[oa]|doblad[oa])(?=\d)/g, "$1 ")
		.replaceAll(":", " : ")
		.replace(/[|()[\]{}–—•/~\-｜"“”]+| l /g, " | ")
		.replace(/[^\p{L}\p{N}|:]+/gu, " ")
		.trim()
		.replace(/ +/g, " ")
		.replace(
			numbered,
			(_, part, number) =>
				`${part} ${NUMBERS.findIndex((same) => same.includes(number)) + 1}`,
		)
		.replace(/(?<=[^|:] )(ii|iii)(?= |$)/g, (roman) => `${roman.length}`);
}

const words = (text: string) =>
	plain(text)
		.replace(/[|: ]+/g, " ")
		.trim();
const quoted = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Words that come and go when a name is written: "e as", "the", and the "parte" of "Duna: Parte 2". */
const SMALL = `e|a|as|o|os|um|uma|de|da|do|das|dos|the|an|of|and|y|el|la|los|las|et|le|les|der|die|und|il|${PART}`;
const small = new RegExp(`^(?:${SMALL})$`);
/** What has to be there for the name to be there. */
const big = (name: string) =>
	name.split(" ").filter((word) => !small.test(word));

/** A name of one word has to be written as it is; a longer one may lose or gain the small words. */
function spelling(name: string): RegExp {
	const needed = big(name);
	const body =
		needed.length < 2
			? name.split(" ").map(quoted).join("[ |:]+")
			: `(?:(?:${SMALL}) )?${needed.map(quoted).join(`[ |:]+(?:(?:${SMALL})[ |:]+)*`)}`;
	return new RegExp(`(?:^|(?<= ))${body}(?= |$)`);
}

/** "Fronteiras do Universo", of "His Dark Materials: Fronteiras do Universo": enough to tell a title by, if it is no number. */
export function subtitleOf(name: string): string | null {
	const parts = plain(name)
		.split(/[|:]/)
		.map((part) => part.trim())
		.filter(Boolean);
	const last = parts.at(-1);
	return parts.length > 1 && last && big(last).length > 1 && !/\d/.test(last)
		? last
		: null;
}

/** A film made again keeps its name: what came with the other one, of `rivals`, is about that. */
function ofAnother(published: number | null, year: number, rivals: number[]) {
	return (
		published !== null &&
		rivals.some((rival) =>
			rival > year
				? published > year + 1 && published >= rival - 2
				: published < year - 2,
		)
	);
}

// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: the same rules, in the same order, as in the apps
function isTheTitle(
	clip: Clip,
	names: string[],
	{ year, series, rivals }: Named,
): { stray: boolean } | null {
	const title = plain(clip.title);
	const flat = words(clip.title);
	const near = (one: number) => year !== null && Math.abs(one - year) <= 1;
	for (const name of new Set(names.map(words).filter(Boolean))) {
		const found = spelling(name).exec(title);
		if (!found) {
			continue;
		}
		const end = found.index + found[0].length;
		const after = title.slice(end).trim();
		const around = `${title.slice(0, found.index)} ${title.slice(end)}`;
		const said = [...around.matchAll(years)].map((one) => Number(one[0]));
		if (
			sequel.test(after) ||
			[...flat.matchAll(anotherPart)].some((one) => !name.includes(one[0]))
		) {
			return null;
		}
		if (!firstPart.test(after)) {
			const next = after.replace(/^:/, "").trim().split(" ")[0];
			// The start of a longer name, unless the year says it is this one.
			if (
				next &&
				next !== "|" &&
				!afterName.test(next) &&
				(year === null || !said.includes(year) || big(name).length < 2)
			) {
				return null;
			}
		}
		if (year !== null && !said.some(near)) {
			if (!series && said.length > 0) {
				return null;
			}
			if (ofAnother(clip.published, year, rivals)) {
				return null;
			}
		}
		// Something else before the name: it may only be mentioned.
		const before = title.slice(0, found.index).replace(/^[ |:]+|[ |:]+$/g, "");
		const stray = before !== "" && !beforeName.test(before);
		if (stray && !name.includes(" ") && !(year && said.includes(year))) {
			return null;
		}
		return { stray };
	}
	return null;
}

function voiceIn(flat: string, channel: string, tongue: Tongue): Voice {
	const dubbed = tongue.dubbed.test(flat);
	if (tongue.fans.test(flat)) {
		return "fan";
	}
	// "Sub Ita" and "VOST Deutsch" name the language of the subtitles.
	if (tongue.subtitled.test(flat) && !(dubbed && tongue.code === "pt")) {
		return "subtitled";
	}
	if (dubbed) {
		const rest = flat.replace(/teaser trailer|trailer teaser/g, "teaser");
		return !aFullTrailer.test(rest) && rest.includes("teaser")
			? "teaser"
			: "dubbed";
	}
	return tongue.home.test(flat) || tongue.home.test(channel)
		? "home"
		: "unsaid";
}

function judge(clip: Clip, named: Named, tongue: Tongue): Pick | null {
	const flat = words(clip.title);
	const channel = words(clip.channel.replace(/(?<=\p{Ll})(?=\p{Lu})/gu, " "));
	if (
		notATrailer.test(flat) ||
		!aTrailer.test(flat) ||
		tongue.abroad?.test(flat) ||
		tongue.abroad?.test(channel) ||
		(clip.seconds !== 0 && (clip.seconds < 30 || clip.seconds > 300))
	) {
		return null;
	}
	const voice = voiceIn(flat, channel, tongue);
	// A name it has elsewhere only counts for a video clearly meant for the reader.
	const title =
		isTheTitle(clip, named.own, named) ??
		(voice === "unsaid" ? null : isTheTitle(clip, named.elsewhere, named));
	if (!title) {
		return null;
	}
	const season = laterSeason.test(flat)
		? 9
		: Number(
				seasonNumber
					.exec(flat)
					?.slice(1)
					.find((one) => one) ?? 1,
			);
	return { clip, voice, season, stray: title.stray };
}

/**
 * A search for a trailer also brings scenes, reviews, sequels and other films. This tells which of `clips`, in
 * the order YouTube gave them, are a trailer of the title in the reader's language, best first.
 */
export function chooseTrailers(
	clips: Clip[],
	named: Named,
	tongue: Tongue,
): string[] {
	const rank = ({ voice, stray, season, clip }: Pick) => [
		VOICES.indexOf(voice),
		stray ? 1 : 0,
		// A first season comes before others, which tell what happened in it.
		season > 1 ? 1 : 0,
		clip.verified ? 0 : 1,
	];
	return clips
		.map((clip) => judge(clip, named, tongue))
		.filter(
			(pick): pick is Pick =>
				pick !== null && pick.voice !== "unsaid" && pick.voice !== "fan",
		)
		.sort((a, b) => {
			const [one, other] = [rank(a), rank(b)];
			const at = one.findIndex((value, index) => value !== other[index]);
			return at < 0 ? 0 : one[at] - other[at];
		})
		.map((pick) => pick.clip.id);
}
