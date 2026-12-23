import { liveAnswer } from "#lib/live/server.js";
import type { RequestHandler } from "./$types";

export const GET: RequestHandler = () => liveAnswer("tv.json");
