import { convertBase64ToUint8Array } from "@ai-sdk/provider-utils";

/** Saved cloned voices have IDs in this form, for example `svc-3f2a...`. */
export const CLONED_VOICE_PREFIX = "svc-";

/**
 * A request is a cloning request when it carries a reference clip, or when the speaker is a
 * saved cloned voice. The reference clip wins when both are set, because the cloning endpoint
 * takes one or the other, never both.
 */
export function isVoiceCloningRequest(
	speaker: string | undefined,
	refAudio: string | Uint8Array | undefined,
): boolean {
	return (
		hasReferenceAudio(refAudio) || !!speaker?.startsWith(CLONED_VOICE_PREFIX)
	);
}

function hasReferenceAudio(
	refAudio: string | Uint8Array | undefined,
): refAudio is string | Uint8Array {
	return refAudio !== undefined && refAudio.length > 0;
}

/**
 * Builds the multipart body for POST /voices/clone. Every field of the stock request passes
 * through, except `speaker`, which becomes `voice_id` (only when there is no reference clip),
 * and `target_language_code`, which the cloning endpoint names `language_code`. The cloning API
 * ignores fields it does not read, so `model` is sent as-is.
 */
export function buildVoiceCloningFormData(
	requestBody: Record<string, unknown>,
	speaker: string | undefined,
	refAudio: string | Uint8Array | undefined,
): FormData {
	const form = new FormData();

	for (const [key, value] of Object.entries(requestBody)) {
		if (key === "speaker" || value === undefined || value === null) continue;
		const name = key === "target_language_code" ? "language_code" : key;
		form.append(name, String(value));
	}

	if (hasReferenceAudio(refAudio)) {
		const bytes =
			typeof refAudio === "string"
				? convertBase64ToUint8Array(refAudio)
				: refAudio;
		// Copy into a fresh buffer so the Blob never aliases the caller's array.
		const blob = new Blob([new Uint8Array(bytes)], { type: "audio/wav" });
		form.append("ref_audio", blob, "reference.wav");
	} else if (speaker) {
		form.append("voice_id", speaker);
	}

	return form;
}
