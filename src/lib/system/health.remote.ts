import type { HealthStatus } from "#lib/nuvio/types.js";
import { getRequestEvent, query } from "$app/server";

export interface HealthReport {
	status: HealthStatus;
	latencyMs: number | null;
}

/**
 * StreamMux health, for the degraded-mode banner. Never throws: a failed or
 * timed-out probe is reported as `down` so the UI can still render.
 */
export const apiHealth = query(async (): Promise<HealthReport> => {
	const { locals } = getRequestEvent();
	try {
		const start = performance.now();
		await locals.nuvio.healthPing();
		return {
			status: "healthy",
			latencyMs: Math.round(performance.now() - start),
		};
	} catch {
		return { status: "down", latencyMs: null };
	}
});
