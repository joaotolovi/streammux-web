import {
	type Abilities,
	BROWSER_COOKIE,
	browserName,
	playsHeader,
	readCard,
	writeCard,
} from "./abilities.ts";

// Ten-bit, because that is how HEVC and AV1 releases come. A browser that only
// has the 8-bit decoder would get a black picture from most of them.
const HEVC = {
	hd: 'video/mp4; codecs="hvc1.2.4.L120.B0"',
	uhd: 'video/mp4; codecs="hvc1.2.4.L153.B0"',
};
const AV1 = {
	hd: 'video/mp4; codecs="av01.0.09M.10"',
	uhd: 'video/mp4; codecs="av01.0.13M.10"',
};
const YEAR_SECONDS = 31_536_000;
// The long side, in real pixels, from which 4K shows more than 1080p.
const UHD_SCREEN = 2500;

interface MediaSourceLike {
	isTypeSupported?: (type: string) => boolean;
}

function decodes(type: string): boolean {
	const scope = globalThis as {
		ManagedMediaSource?: MediaSourceLike;
		MediaSource?: MediaSourceLike;
	};
	const source = scope.ManagedMediaSource ?? scope.MediaSource;
	return source?.isTypeSupported
		? source.isTypeSupported(type)
		: document.createElement("video").canPlayType(type) !== "";
}

/** Decodes it, and fast enough: a browser may accept 4K it plays at 5 fps. */
async function plays(
	type: string,
	picture: { width: number; height: number; bitrate: number },
): Promise<boolean> {
	if (!decodes(type)) {
		return false;
	}
	try {
		const info = await navigator.mediaCapabilities.decodingInfo({
			type: "media-source",
			video: { contentType: type, framerate: 24, ...picture },
		});
		return info.supported && info.smooth;
	} catch {
		// No Media Capabilities here: the decoder's own word is all there is.
		return true;
	}
}

const HD = { width: 1920, height: 1080, bitrate: 12_000_000 };
const UHD = { width: 3840, height: 2160, bitrate: 40_000_000 };

export async function measureAbilities(): Promise<Abilities> {
	const [hevc, av1, hevcUhd, av1Uhd] = await Promise.all([
		plays(HEVC.hd, HD),
		plays(AV1.hd, HD),
		plays(HEVC.uhd, UHD),
		plays(AV1.uhd, UHD),
	]);
	const longSide =
		Math.max(screen.width, screen.height) * (devicePixelRatio || 1);
	return {
		hevc,
		av1,
		// Every codec that is claimed has to manage it: which one a 4K release
		// uses is not known beforehand.
		"4k":
			longSide >= UHD_SCREEN &&
			(hevc || av1) &&
			(!hevc || hevcUhd) &&
			(!av1 || av1Uhd),
		hdr: (hevc || av1) && matchMedia("(dynamic-range: high)").matches,
		dv: false,
	};
}

function currentCard() {
	const entry = document.cookie
		.split("; ")
		.find((cookie) => cookie.startsWith(`${BROWSER_COOKIE}=`));
	return readCard(entry?.slice(BROWSER_COOKIE.length + 1));
}

/** Measures and keeps it for the server. The id stays the same across visits. */
export async function rememberBrowser(): Promise<void> {
	const plays = playsHeader(await measureAbilities());
	const value = writeCard({
		id: currentCard()?.id ?? newId(),
		plays,
		name: browserName(navigator.userAgent),
	});
	const secure = location.protocol === "https:" ? "; Secure" : "";
	// biome-ignore lint/suspicious/noDocumentCookie: the Cookie Store API is missing in Firefox and older Safari
	document.cookie = `${BROWSER_COOKIE}=${value}; Path=/; Max-Age=${YEAR_SECONDS}; SameSite=Lax${secure}`;
}

function newId(): string {
	// `randomUUID` exists only on https and localhost.
	const bytes = crypto.getRandomValues(new Uint8Array(16));
	return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join(
		"",
	);
}
