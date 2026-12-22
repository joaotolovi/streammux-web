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
		startPosition: startTime > 0 ? startTime : -1,
		manifestLoadPolicy: patient(OPENING_MS, 4),
		playlistLoadPolicy: patient(OPENING_MS, 4),
		fragLoadPolicy: patient(SEGMENT_MS, 6),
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
