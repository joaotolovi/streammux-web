import { describe, expect, it, vi } from "vitest";
import { bitmapType, channelLogo } from "./logo.ts";

const PNG = new Uint8Array([
	0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10, 0, 0, 0, 13,
]);
// A public address, so that no name is looked up.
const HOST = "http://93.184.216.34";
const answering = (body: BodyInit) =>
	vi.fn(async () => new Response(body)) as unknown as typeof fetch;

describe("channel logos", () => {
	it("hands on a bitmap, whatever type its server claims", async () => {
		const answer = await channelLogo(`${HOST}/a.png`, answering(PNG));
		expect(answer.status).toBe(200);
		expect(answer.headers.get("content-type")).toBe("image/png");
	});

	it("refuses pages, drawings with scripts and private addresses", async () => {
		const svg = "<svg xmlns='http://www.w3.org/2000/svg'><script/></svg>";
		expect(bitmapType(new TextEncoder().encode(svg))).toBeNull();
		expect((await channelLogo(`${HOST}/a.svg`, answering(svg))).status).toBe(
			404,
		);
		const fetchImpl = answering(PNG);
		for (const address of [
			"http://127.0.0.1/a.png",
			"http://10.0.0.8/a.png",
			"file:///etc/passwd",
		]) {
			expect((await channelLogo(address, fetchImpl)).status).toBe(404);
		}
		expect(fetchImpl).not.toHaveBeenCalled();
	});
});
