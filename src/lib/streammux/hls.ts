import type Hls from "hls.js";
import type { ErrorData, HlsConfig, LoadPolicy } from "hls.js";

// StreamMux answers a playlist or a segment once it has it: the first one after
// it found, checked and opened a source, one after a seek once the source got
// there. A player that hangs up earlier makes it start over.
const OPENING_MS = 240_000;
const SEGMENT_MS = 90_000;

function patient(waitMs: number, retries: number): LoadPolicy {
	return {
		default: {
			maxTimeToFirstByteMs: waitMs,
			maxLoadTimeMs: waitMs + 30_000,
			timeoutRetry: { maxNumRetry: 1, retryDelayMs: 0, maxRetryDelayMs: 0 },
			errorRetry: {
				maxNumRetry: retries,
				retryDelayMs: 1000,
				maxRetryDelayMs: 8000,
			},
		},
	};
}

/** Starts at `startTime`, so StreamMux never opens a film twice to resume it. */
export function hlsConfig(startTime: number): Partial<HlsConfig> {
	return {
		maxBufferLength: 30,
		backBufferLength: BACK_S,
		startPosition: startTime > 0 ? startTime : -1,
		// Few tries here: the keeper goes on from there, elsewhere if need be.
		manifestLoadPolicy: patient(OPENING_MS, 2),
		playlistLoadPolicy: patient(OPENING_MS, 2),
		fragLoadPolicy: patient(SEGMENT_MS, 2),
	};
}

const BACK_S = 30;
const AHEAD_S = 600;
const LEAST_BYTES = 30e6;

/**
 * Keeps what the player holds within what the browser takes. Chrome refuses a
 * segment past some 150 MB of picture, and hls.js answers each refusal by
 * looking half as far ahead, for good: a heavy film ended up asking for a
 * segment only once the one before it had played, and stopped at every one.
 * Here the seconds held come from what a second of this film weighs.
 */
export function fitBuffer(
	config: Pick<HlsConfig, "maxMaxBufferLength" | "backBufferLength">,
	mostBytes = 140e6,
) {
	let bytes = mostBytes;
	let segments: { bytes: number; seconds: number }[] = [];
	const adjust = () => {
		if (segments.length === 0) {
			return;
		}
		const heaviest = Math.max(...segments.map((s) => s.bytes / s.seconds));
		const segment = Math.max(...segments.map((s) => s.seconds));
		const held = bytes / heaviest;
		const back = Math.min(held / 5, BACK_S);
		config.backBufferLength = back;
		// A segment is dropped, and loaded, as a whole: one more of each is held.
		config.maxMaxBufferLength = Math.min(
			Math.max(held - Math.max(back, segment) - 2 * segment, segment + 1),
			AHEAD_S,
		);
	};
	return {
		loaded(size: number, seconds: number) {
			if (size > 0 && seconds > 0) {
				segments = [...segments.slice(-7), { bytes: size, seconds }];
				adjust();
			}
		},
		/** The browser takes less than thought. */
		full() {
			bytes = Math.max(bytes * 0.8, LEAST_BYTES);
			adjust();
		},
	};
}

/**
 * When no source worked StreamMux plays a short notice, marked in the playlist:
 * here it is an error screen instead, and nothing is recorded as watched.
 */
export function startFailed(
	sessionData: Record<string, unknown> | null | undefined,
): boolean {
	return Boolean(sessionData?.["stream.streammux.failed"]);
}

const RECOVERIES = 3;
const RECOVERY_WINDOW_MS = 60_000;

/**
 * Most of what hls.js calls fatal is over a moment later (a dropped connection,
 * a decoder that lost its place): try again there, but not forever. The
 * returned function is false when the error is really the end.
 */
export function createHlsRecovery(
	hls: Pick<Hls, "levels" | "startLoad" | "recoverMediaError">,
	now: () => number = Date.now,
): (data: Pick<ErrorData, "type">) => boolean {
	let recent: number[] = [];
	return ({ type }) => {
		const at = now();
		recent = recent.filter((time) => at - time < RECOVERY_WINDOW_MS);
		// Without levels there is no playlist to go on with.
		if (recent.length >= RECOVERIES || hls.levels.length === 0) {
			return false;
		}
		if (type === "networkError") {
			hls.startLoad();
		} else if (type === "mediaError") {
			hls.recoverMediaError();
		} else {
			return false;
		}
		recent.push(at);
		return true;
	};
}
