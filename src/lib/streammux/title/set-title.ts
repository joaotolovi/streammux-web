/** A title ready to be set: `name` in one of three sizes, and below it, small, the `rest` of a long one. */
export interface SetTitle {
	name: string;
	size: number;
	rest: string | null;
}

/** "Harry Potter e a …", "Indiana Jones and the …": a name of two or three words, and then the adventure. */
const HERO_AND =
	/^((?:\p{Lu}[\p{L}\p{N}'’.-]+ ){1,2}?\p{Lu}[\p{L}\p{N}'’.-]+) ((?:e|and|y) (?:o|a|os|as|the|el|la|los|las) .+)$/u;
const STARTS_WITH_ARTICLE = /^(?:O|A|Os|As|The|El|La|Los|Las) /;
/** The dash comes first: in "Missão: Impossível - O Acerto Final" the colon belongs to the name. */
const PARTINGS = [" - ", " – ", ": "];
const SIZES = [0, 1, 2];
const SMALLEST = 2;

/**
 * Where a title is parted and how large it is set. Short ones stand in one large line. A longer one is parted
 * where it says so itself, and one that says nothing gets smaller, never losing its end. `lines` counts the
 * lines a text takes at a size.
 */
export function setTitle(
	title: string,
	lines: (text: string, size: number) => number,
): SetTitle {
	if (lines(title, 0) === 1) {
		return { name: title, size: 0, rest: null };
	}
	const hero = STARTS_WITH_ARTICLE.test(title) ? null : HERO_AND.exec(title);
	if (hero && lines(hero[1], 0) === 1) {
		return { name: hero[1], size: 0, rest: hero[2] };
	}
	for (const parting of PARTINGS) {
		const at = title.indexOf(parting);
		const name = title.slice(0, Math.max(at, 0)).trim();
		const rest = title.slice(at + parting.length).trim();
		if (at < 0 || name.length < 3 || !rest || / (?:ou|or|o)$/.test(name)) {
			continue;
		}
		const size = SIZES.find((one) => lines(name, one) === 1);
		if (size !== undefined) {
			return { name, size, rest };
		}
	}
	const size = SIZES.slice(1).find((one) => lines(title, one) <= 2);
	return { name: title, size: size ?? SMALLEST, rest: null };
}
