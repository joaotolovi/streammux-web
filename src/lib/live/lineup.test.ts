import { describe, expect, it } from "vitest";
import {
	channelLink,
	channelsOf,
	guideCells,
	type LiveLineup,
	neighbour,
	progress,
	searchChannels,
} from "./lineup.ts";

const lineup: LiveLineup = {
	playable: true,
	folders: ["Abertos", "Notícias"],
	play: "https://example.test/tv/t/{id}/index.m3u8",
	channels: [
		{
			id: 1,
			name: "Globo",
			folder: 0,
			shows: [{ start: 100, stop: 200, title: "Jornal da Manhã" }],
		},
		{ id: 2, name: "SBT", folder: 0 },
		{ id: 3, name: "Jornal 24h", folder: 1 },
	],
};
const ids = (channels: { id: number }[]) => channels.map(({ id }) => id);

describe("live lineup", () => {
	it("keeps the server's order and skips favorites that left", () => {
		expect(ids(channelsOf(lineup, 0, [], []))).toEqual([1, 2]);
		expect(ids(channelsOf(lineup, "favorites", [3, 9, 1], []))).toEqual([3, 1]);
	});

	it("finds names before what is on now, without accents", () => {
		expect(ids(searchChannels(lineup, "jornal", 150))).toEqual([3, 1]);
		expect(ids(searchChannels(lineup, "manha", 150))).toEqual([1]);
		expect(ids(searchChannels(lineup, "manha", 250))).toEqual([]);
	});

	it("has no link without a plan", () => {
		const [first] = lineup.channels;
		expect(channelLink(lineup, first)).toBe(
			"https://example.test/tv/t/1/index.m3u8",
		);
		expect(channelLink({ ...lineup, playable: false }, first)).toBeNull();
	});

	it("goes around when zapping", () => {
		expect(neighbour(lineup.channels, 3, 1)?.id).toBe(1);
		expect(neighbour(lineup.channels, 1, -1)?.id).toBe(3);
	});

	it("fills the gaps of the timetable", () => {
		const cells = guideCells(
			[
				{ start: 0, stop: 150, title: "a" },
				{ start: 160, stop: 400, title: "b" },
			],
			100,
			200,
		);
		expect(
			cells.map(({ show, left, width }) => [show?.title, left, width]),
		).toEqual([
			["a", 0, 50],
			[undefined, 50, 10],
			["b", 60, 40],
		]);
		expect(progress({ start: 5, stop: 5, title: "x" }, 5)).toBe(0);
	});
});
