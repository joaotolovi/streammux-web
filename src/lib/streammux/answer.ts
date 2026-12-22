import type { ResolvedStream } from "#lib/watch/stream-format.js";

/**
 * Without an active plan StreamMux answers a search with one link, to the
 * account's page. `managed` accounts get their access from somebody else.
 */
export type PlanMissing = "owner" | "managed" | null;

export function planMissing(
	streams: ResolvedStream[] | null | undefined,
): PlanMissing {
	const link = streams?.find((stream) =>
		stream.externalUrl?.includes("/account?upgrade="),
	);
	if (!link) {
		return null;
	}
	return link.managed ? "managed" : "owner";
}

/** StreamMux puts what to play first; there is nothing to choose from here. */
export function streamToPlay(
	streams: ResolvedStream[] | null | undefined,
): ResolvedStream | null {
	return (
		streams?.find(
			(stream) => stream.url?.startsWith("http") && !stream.infoHash,
		) ?? null
	);
}
