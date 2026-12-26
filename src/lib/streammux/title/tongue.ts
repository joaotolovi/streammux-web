/** How trailers in a language are asked for, and how their titles say they are dubbed or subtitled. */
export interface Tongue {
	code: string;
	region: string;
	/** What follows the name and the year in the search. */
	ask: string;
	dubbed: RegExp;
	subtitled: RegExp;
	fans: RegExp;
	/** Said by trailers for another country: in the same language, or in one that is easily taken for it. */
	abroad?: RegExp;
	/** How channels for the reader's country call themselves. */
	home: RegExp;
}

const word = (any: string) => new RegExp(`\\b(?:${any})\\b`);

/** Only languages whose searches were tried out; null where a trailer in English is what the page already has. */
const TONGUES: Record<string, Tongue> = {
	pt: {
		code: "pt",
		region: "BR",
		ask: "trailer dublado",
		dubbed: word("dublad[oa]|(?<!english |hindi |spanish )dub(?:bed)?"),
		subtitled: word("legendad[oa]|leg|legendas?"),
		fans: word("fan ?dublad\\w+|fandub|fan dub"),
		abroad: word(
			"pt pt|portugal|dobrad[oa]|doblad[oa]|subtitulad\\w*|espanol|castellano|latino",
		),
		home: word("brasil\\w*|brazil|br"),
	},
	es: {
		code: "es",
		region: "MX",
		ask: "tráiler español latino doblado",
		dubbed: word("doblad[oa]|latino|espanol"),
		subtitled: word("subtitulad[oa]|subs?|vose|subtitulos"),
		fans: word("fandub|fan dub|fandoblaje"),
		home: word(
			"latinoamerica|latin america|latam|latino|mexico|argentina|colombia|chile",
		),
	},
	fr: {
		code: "fr",
		region: "FR",
		ask: "bande annonce VF",
		dubbed: word("vf|francais|francaise"),
		subtitled: word("vost|vostfr|stfr|vo"),
		fans: word("fandub|fan dub"),
		home: word("france|fr"),
	},
	de: {
		code: "de",
		region: "DE",
		ask: "trailer deutsch",
		dubbed: word("deutsch|german|synchro"),
		subtitled: word("omu|untertitel|ov"),
		fans: word("fandub|fan dub"),
		home: word("deutschland|germany|austria"),
	},
};

export const tongueOf = (locale: string): Tongue | null =>
	TONGUES[locale.split("-")[0]] ?? null;
