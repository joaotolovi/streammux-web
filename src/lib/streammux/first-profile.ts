import { m } from "#lib/i18n/index.js";
import type { NuvioClient } from "#lib/nuvio/index.js";

/** What of a profile matters to walk in without asking. */
interface Listed {
	profile_index: number;
	pin_enabled: boolean;
}

/**
 * The profile to enter without the picker: the only one there is, or the
 * first one of a new account, created here. Null when there is something to
 * ask (several profiles, or a PIN).
 */
export async function onlyProfile(
	nuvio: NuvioClient,
	profiles: Listed[],
): Promise<number | null> {
	if (profiles.length === 0) {
		await nuvio.profiles.replace({
			p_client_max_profiles: 6,
			p_profiles: [
				{
					profile_index: 1,
					name: m.smx_first_profile(),
					avatar_color_hex: "#5B43FF",
					avatar_id: null,
				},
			],
		});
		return 1;
	}
	return profiles.length === 1 && !profiles[0].pin_enabled
		? profiles[0].profile_index
		: null;
}
