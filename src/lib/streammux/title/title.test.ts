import { describe, expect, it } from "vitest";
import { badgesOf, spokenIn } from "./badges.ts";
import { heldSearch, openAddress, openTitle } from "./open.ts";
import { setTitle } from "./set-title.ts";
import { tongueOf } from "./tongue.ts";
import { type Clip, chooseTrailers, type Named } from "./trailer-choice.ts";
import { clipsOf } from "./youtube.ts";

const stream = (description: string) => ({ description, title: null });
const WORDS = { dubbed: "Dublado", original: "Áudio original" };

describe("the badges under Play", () => {
	it("are those of the picture and of the sound that play", () => {
		expect(
			badgesOf(
				stream(
					"2024 • ★ 7.9\nVídeo: 2160p • WEB-DL • HEVC • HDR10 • DV • HDR+DV\nÁudio: Portuguese (Brazil) • Atmos • DD+ • 5.1",
				),
			),
		).toEqual(["4K", "Dolby Vision", "Dolby Atmos"]);
		expect(
			badgesOf(
				stream("Vídeo: 2160p • HDR10+ • HDR\nÁudio: English • TrueHD • 7.1"),
			),
		).toEqual(["4K", "HDR10+", "7.1"]);
		expect(badgesOf(stream("Vídeo: 480p • AVC\nÁudio: English • 2.0"))).toEqual(
			[],
		);
	});

	const spoken = (
		audio: string,
		from: { language?: string; country?: string } = {},
	) => spokenIn(stream(`Vídeo: 2160p\nÁudio: ${audio}`), "pt", from, WORDS);

	it("say dubbed only of a title known to come from elsewhere", () => {
		expect(spoken("Português (+1) • DD+ • 5.1", { language: "en" })).toBe(
			"Dublado",
		);
		expect(
			spoken("Português • AAC", { country: "United States, Canada" }),
		).toBe("Dublado");
		expect(spoken("Português • AAC", { country: "Brazil" })).toBe("Português");
		expect(spoken("Português • AAC")).toBe("Português");
	});

	it("tell any other language by its name for the reader", () => {
		expect(spoken("English • Atmos • 7.1", { language: "en" })).toBe("Inglês");
		expect(spoken("한국어 (+2) • AAC")).toBe("Coreano");
		expect(spoken("日本語")).toBe("Japonês");
		expect(spoken("Original • DDP")).toBe("Áudio original");
	});
});

describe("the title without a logo", () => {
	// 20 characters fill a line at the largest size.
	const lines = (text: string, size: number) =>
		Math.ceil(text.length / [20, 25, 30][size]);

	it("is parted where it says so itself", () => {
		expect(setTitle("Moana", lines)).toEqual({
			name: "Moana",
			size: 0,
			rest: null,
		});
		expect(setTitle("Harry Potter e a Pedra Filosofal", lines)).toEqual({
			name: "Harry Potter",
			size: 0,
			rest: "e a Pedra Filosofal",
		});
		expect(setTitle("Missão: Impossível - O Acerto Final", lines)).toEqual({
			name: "Missão: Impossível",
			size: 0,
			rest: "O Acerto Final",
		});
	});
});

const pt = tongueOf("pt");
if (!pt) {
	throw new Error("no Portuguese");
}
const clip = (id: string, more: Partial<Clip> = {}): Clip => ({
	id,
	title: id,
	seconds: 145,
	verified: false,
	channel: "",
	published: null,
	...more,
});
const named = (own: string[], more: Partial<Named> = {}): Named => ({
	own,
	elsewhere: [],
	rivals: [],
	year: null,
	series: false,
	...more,
});
const chosen = (title: string, of: Named, more: Partial<Clip> = {}) =>
	chooseTrailers([clip(title, more)], of, pt).length === 1;

describe("the trailer in the reader's language", () => {
	it("knows a name however it is written, and a longer one is another title", () => {
		const dune = named(["Duna: Parte Dois", "Duna 2"], {
			elsewhere: ["Dune: Part Two"],
			year: 2024,
		});
		for (const title of [
			"DUNA 2 TRAILER OFICIAL DUBLADO 4K",
			"Duna: Parte 2 | Trailer Dublado",
			"Duna Parte II - Trailer Dublado",
			"Dune Part Two | Trailer Dublado",
		]) {
			expect(chosen(title, dune), title).toBe(true);
		}
		for (const title of [
			"Duna: Parte Três | Trailer Final Dublado",
			"Duna | Trailer Dublado",
			"DUNA 3 Trailer 2 Dublado Oficial (2026)",
		]) {
			expect(chosen(title, dune), title).toBe(false);
		}
		const potter = named(["Harry Potter e as Relíquias da Morte - Parte 1"], {
			year: 2010,
		});
		expect(
			chosen(
				"Harry Potter Relíquias da Morte Parte 1 - Trailer Dublado",
				potter,
			),
		).toBe(true);
		expect(
			chosen(
				"Harry Potter e as Relíquias da Morte - Parte 2 | Trailer Dublado",
				potter,
			),
		).toBe(false);
	});

	it("does not take a film made again for the first one", () => {
		const moana = (year: number, rival: number) =>
			named(["Moana: Um Mar de Aventuras", "Moana"], { year, rivals: [rival] });
		const title = "Moana | Trailer Oficial Dublado";
		expect(chosen(title, moana(2016, 2026), { published: 2026 })).toBe(false);
		expect(chosen(title, moana(2026, 2016), { published: 2026 })).toBe(true);
		expect(chosen(title, moana(2016, 2026), { published: 2017 })).toBe(true);
	});

	it("puts a dub before subtitles, and leaves out what is no trailer or not for the reader", () => {
		const film = named(["Robô Selvagem"], { year: 2024 });
		expect(
			chooseTrailers(
				[
					clip("Robô Selvagem | Trailer Legendado"),
					clip("Robô Selvagem Trailer Dublado Reação"),
					clip("Robô Selvagem | Trailer (2024)"),
					clip("Robô Selvagem | Trailer Dublado Portugal"),
					clip("Robô Selvagem | Trailer Dublado"),
				],
				film,
				pt,
			),
		).toEqual([
			"Robô Selvagem | Trailer Dublado",
			"Robô Selvagem | Trailer Legendado",
		]);
	});

	it("reads the videos of a page of results", () => {
		const page = `<script>var ytInitialData = ${JSON.stringify({
			contents: [
				{
					videoRenderer: {
						videoId: "abc",
						title: { runs: [{ text: "Moana | " }, { text: "Trailer" }] },
						lengthText: { simpleText: "2:25" },
						ownerText: { runs: [{ text: "Disney" }] },
						ownerBadges: [],
						publishedTimeText: { simpleText: "há 9 anos" },
					},
				},
				{ videoRenderer: { videoId: "live", title: { simpleText: "x" } } },
			],
		})};</script>`;
		expect(clipsOf(page, 2026).filter((one) => one.id === "abc")).toEqual([
			{
				id: "abc",
				title: "Moana | Trailer",
				seconds: 145,
				verified: true,
				channel: "Disney",
				published: 2017,
			},
		]);
		expect(clipsOf("<html>")).toEqual([]);
	});
});

describe("the open page", () => {
	const STREAMS =
		"https://api.example/managed/a/b/stream/series/tt1%3A1%3A4.json";

	it("asks the same question at another address", () => {
		expect(openAddress(STREAMS, 754.9)).toBe(
			"https://api.example/managed/a/b/open/series/tt1%3A1%3A4.json?preview=1&at=754",
		);
		expect(openAddress("https://api.example/x", 0)).toBeNull();
	});

	it("gives its answer to the search, and the preview to the page", async () => {
		const previews: string[] = [];
		const body = new Response(
			': \n\nevent: preview\ndata: {"url":"p"}\n\nevent: streams\ndata: {"streams":[]}\n\n',
		);
		const open = openTitle({
			key: "one",
			ask: () => Promise.resolve(body),
			onPreview: (data) => previews.push(data),
		});
		const held = heldSearch("one");
		await open;
		expect(previews).toEqual(['{"url":"p"}']);
		expect(await held).toEqual({ streams: [] });
		expect(heldSearch("two")).toBeNull();
	});

	it("leaves the search to itself when it fails", async () => {
		const open = openTitle({
			key: "bad",
			ask: () => Promise.resolve(new Response("", { status: 502 })),
			onPreview: () => undefined,
		});
		const held = heldSearch("bad");
		await expect(open).rejects.toThrow();
		expect(await held).toBeNull();
	});
});
