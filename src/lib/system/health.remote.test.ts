import { describe, expect, it, vi } from "vitest";

const event = { locals: {} as Record<string, unknown> };
vi.mock("$app/server", () => ({
	query: (schemaOrFn: unknown, fn?: unknown) => fn ?? schemaOrFn,
	getRequestEvent: () => event,
}));

import { apiHealth } from "./health.remote.ts";

function withPing(healthPing: () => unknown) {
	event.locals = { nuvio: { healthPing } };
}

describe("apiHealth", () => {
	it("is healthy when StreamMux answers", async () => {
		withPing(async () => true);
		expect(await apiHealth()).toMatchObject({ status: "healthy" });
	});

	it("reports 'down' when the ping fails", async () => {
		withPing(async () => {
			throw new Error("network");
		});
		expect(await apiHealth()).toEqual({ status: "down", latencyMs: null });
	});
});
