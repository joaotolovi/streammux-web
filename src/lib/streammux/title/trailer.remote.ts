import * as v from "valibot";
import type { AddonClient } from "#lib/addons/client.js";
import { getAddonClient, titleMeta } from "#lib/addons/server.js";
import type { Meta } from "#lib/addons/types.js";
import { getVersion } from "#lib/core/version.js";
import { getLocale } from "#lib/i18n/index.js";
import { requireProfile } from "#lib/server/guards.js";
import { CACHE } from "#lib/services/index.js";
import { query } from "$app/server";
import { type Tongue, tongueOf } from "./tongue.ts";
import { chooseTrailers, type Named, subtitleOf } from "./trailer-choice.ts";
import { clipsOf } from "./youtube.ts";

const DAY_MS = 24 * 60 * 60 * 1000;
const QUIET_MS = 20 * 60 * 1000;
const MOST = 4;
let quietUntil = 0;

/** Null when YouTube did not answer, which says nothing about the title. */
async function ask(words: string, tongue: Tongue) {
	if (Date.now() < quietUntil) {
		return null;
	}
	const url = new URL("https://www.youtube.com/results");
	url.searchParams.set("search_query", `${words} ${tongue.ask}`);
	url.searchParams.set("hl", tongue.code);
	url.searchParams.set("gl", tongue.region);
	try {
		const response = await fetch(url, {
			headers: {
				"user-agent": `StreamMuxWeb/${getVersion()}`,
				"accept-language": `${tongue.code}-${tongue.region}`,
			},
			redirect: "manual",
			signal: AbortSignal.timeout(10_000),
		});
		// Asked too much: it says so, or sends to a page for people. It is left alone for a while.
		if (
			response.status === 429 ||
			(response.status >= 300 && response.status < 400)
		) {
			quietUntil = Date.now() + QUIET_MS;
		}
		return response.ok ? clipsOf(await response.text()) : null;
	} catch {
		return null;
	}
}

const yearOf = (meta: { releaseInfo?: string | null }) =>
	Number.parseInt(meta.releaseInfo ?? "", 10) || null;

/** StreamMux's own search answers in the language of the profile. */
async function namesOf(
	client: AddonClient,
	type: string,
	id: string,
	meta: Meta,
): Promise<Named> {
	const year = yearOf(meta);
	const found = await client
		.getCatalog({
			type,
			id: "smx-search",
			search: [meta.name, year].filter(Boolean).join(" "),
		})
		.catch(() => null);
	const metas = found?.metas ?? [];
	const mine = metas.find((one) => one.id === id || one.id === meta.imdb_id);
	const own = [
		...new Set([mine?.name, meta.name].filter((one) => one != null)),
	];
	return {
		own,
		elsewhere: own.map(subtitleOf).filter((one) => one !== null),
		rivals: metas
			.filter((one) => one !== mine && one.name === own[0])
			.map(yearOf)
			.filter((one) => one !== null),
		year,
		series: type === "series",
	};
}

/** The YouTube videos to show behind a title's page, best first: in the reader's language, then the page's own. */
export const trailersBehind = query(
	v.object({ type: v.string(), id: v.string() }),
	async ({ type, id }): Promise<string[]> => {
		const { event } = requireProfile();
		const meta = (await titleMeta(type, id))?.meta;
		if (!meta) {
			return [];
		}
		const listed = (meta.trailerStreams ?? []).map((one) => one.ytId);
		const tongue = tongueOf(getLocale());
		if (!tongue) {
			return listed.slice(0, MOST);
		}
		const cache = event.locals.services.get(CACHE);
		const key = `smx-trailer:1:${tongue.code}:${type}:${id}`;
		let own = await cache.get<string[]>(key);
		if (!own) {
			const { client } = await getAddonClient();
			const named = await namesOf(client, type, id, meta);
			const clips = await ask(
				[named.own[0], named.year].filter(Boolean).join(" "),
				tongue,
			);
			own = clips ? chooseTrailers(clips, named, tongue).slice(0, MOST) : [];
			if (clips) {
				// A dub often comes out after the first trailer.
				await cache.set(key, own, own.length > 0 ? 14 * DAY_MS : DAY_MS);
			}
		}
		return [...new Set([...own, ...listed])].slice(0, MOST);
	},
);
