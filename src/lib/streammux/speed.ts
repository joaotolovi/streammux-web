/**
 * How fast films arrive here: measured when the app opens, kept right by the
 * ones that play, and told to StreamMux with every search, so a film starts in
 * a source this network carries.
 *
 * Shared by the browser, which measures and keeps it in a cookie, and by the
 * server, which reads it back: streams are searched from there.
 */
export const SPEED_COOKIE = "smx_speed";

const WEEK_SECONDS = 604_800;
const KEPT = 10;
const ENOUGH = 3;
/** A shorter download says how it starts, not how fast it goes. */
const LEAST_S = 1;
const LEAST_BYTES = 8e6;

/** Mbps from the cookie; null for one this app did not write: it ends up in a header. */
export function readSpeed(value: string | undefined): string | null {
	return value && /^\d{1,3}(\.\d)?$/.test(value) ? value : null;
}

/** The speed most downloads come near to, whatever held some of them back. */
export function createSpeedometer(known: number, save: (mbps: number) => void) {
	let sure: number[] = [];
	let brief: number[] = [];
	let kept = known;

	const usual = (rates: number[]) =>
		rates.toSorted((a, b) => a - b)[Math.floor((rates.length - 1) * 0.75)] ?? 0;
	function keep(mbps: number) {
		if (Math.abs(mbps - kept) > kept * 0.05) {
			kept = Math.round(Math.min(mbps, 999) * 10) / 10;
			save(kept);
		}
	}

	function loaded(bytes: number, seconds: number) {
		if (!(bytes > 0 && seconds > 0)) {
			return;
		}
		const mbps = (bytes * 8) / seconds / 1e6;
		if (seconds >= LEAST_S || bytes >= LEAST_BYTES) {
			sure = [...sure, mbps].slice(-KEPT);
			if (sure.length >= ENOUGH) {
				keep(usual(sure));
			}
			return;
		}
		// Too short to tell how fast it is, but it is at least this fast.
		brief = [...brief, mbps].slice(-KEPT);
		if (kept > 0 && brief.length >= ENOUGH && usual(brief) > kept) {
			keep(usual(brief));
		}
	}
	return {
		loaded,
		/** A film was too heavy: this is what arrived of it. */
		stoppedAt(mbps: number) {
			if (mbps > 0) {
				sure = [];
				brief = [];
				keep(mbps);
			}
		},
	};
}

/** The connection takes this long to reach its speed. */
const RAMP_MS = 500;
const TEST_MS = 2500;

/** Mbps this download arrives at once it is at speed; 0 when it says nothing. */
export async function measureDownload(
	body: ReadableStream<Uint8Array>,
	clock: () => number = () => performance.now(),
): Promise<number> {
	const reader = body.getReader();
	let first = 0;
	let from = 0;
	let bytes = 0;
	let now = 0;
	for (;;) {
		// biome-ignore lint/performance/noAwaitInLoops: a stream is read piece by piece
		const { done, value } = await reader.read();
		if (done) {
			break;
		}
		now = clock();
		if (!first) {
			first = now;
			from = now;
			continue;
		}
		if (from === first && now - first >= RAMP_MS) {
			from = now;
			bytes = 0;
			continue;
		}
		bytes += value.byteLength;
		if (now - first >= TEST_MS) {
			void reader.cancel().catch(() => undefined);
			break;
		}
	}
	return now > from ? (bytes * 8) / (now - from) / 1000 : 0;
}

/** What this browser last measured, 0 when nothing. */
export function browserSpeed(): number {
	const entry = document.cookie
		.split("; ")
		.find((cookie) => cookie.startsWith(`${SPEED_COOKIE}=`));
	return Number(readSpeed(entry?.slice(SPEED_COOKIE.length + 1)) ?? 0);
}

export function saveBrowserSpeed(mbps: number) {
	const kept = Math.round(Math.min(mbps, 999) * 10) / 10;
	const secure = location.protocol === "https:" ? "; Secure" : "";
	// biome-ignore lint/suspicious/noDocumentCookie: the Cookie Store API is missing in Firefox and older Safari
	document.cookie = `${SPEED_COOKIE}=${kept}; Path=/; Max-Age=${WEEK_SECONDS}; SameSite=Lax${secure}`;
}

/** Follows the films from what this browser last measured. */
export function browserSpeedometer() {
	return createSpeedometer(browserSpeed(), saveBrowserSpeed);
}
