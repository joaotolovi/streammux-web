import type { Clip } from "./trailer-choice.ts";

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json =>
	typeof value === "object" && value !== null && !Array.isArray(value);

function textOf(field: unknown): string {
	if (!isObject(field)) {
		return "";
	}
	if (typeof field.simpleText === "string") {
		return field.simpleText;
	}
	return Array.isArray(field.runs)
		? field.runs
				.map((run) => (isObject(run) ? String(run.text ?? "") : ""))
				.join("")
		: "";
}

/** "há 9 anos"; what is newer comes in months, weeks or days. */
const IN_YEARS =
	/(\d+) (?:anos?|years?|años?|ans?|Jahr\p{L}*|ann[io])(?!\p{L})/u;

function clipOf(video: Json, thisYear: number): Clip | null {
	const length = textOf(video.lengthText).split(":").map(Number);
	if (typeof video.videoId !== "string" || length.some(Number.isNaN)) {
		return null;
	}
	const ago = textOf(video.publishedTimeText);
	return {
		id: video.videoId,
		title: textOf(video.title),
		seconds: length.reduce((sum, part) => sum * 60 + part, 0),
		verified: "ownerBadges" in video,
		channel: textOf(video.ownerText),
		published: ago ? thisYear - Number(IN_YEARS.exec(ago)?.[1] ?? 0) : null,
	};
}

/** The videos of a page of YouTube results, in its order. */
export function clipsOf(
	page: string,
	thisYear = new Date().getFullYear(),
): Clip[] {
	const mark = "ytInitialData = ";
	const start = page.indexOf(mark);
	const end = page.indexOf(";</script>", start);
	if (start < 0 || end < 0) {
		return [];
	}
	const clips: Clip[] = [];
	const look = (at: unknown) => {
		if (Array.isArray(at)) {
			at.forEach(look);
			return;
		}
		if (!isObject(at)) {
			return;
		}
		const found = at.videoRenderer;
		const clip = isObject(found) ? clipOf(found, thisYear) : null;
		if (clip) {
			clips.push(clip);
			return;
		}
		Object.values(at).forEach(look);
	};
	look(JSON.parse(page.slice(start + mark.length, end)));
	return clips.slice(0, 10);
}
