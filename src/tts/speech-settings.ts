import { lazySchema, zodSchema } from "@ai-sdk/provider-utils";
import { z } from "zod";
import type { SarvamLanguageCode } from "@/config";
import type { Includes } from "@/utils";
import type { GetSpeakerVoicesType, SpeakersType } from "./speech-config";

/**
 * Specifies the speech generation model to use.
 */
export type SpeechModelId = "bulbul:v3" | "bulbul:v4-flash" | (string & {});

export const outputAudioCodecSchema = z.enum([
	"mp3",
	"linear16",
	"mulaw",
	"alaw",
	"opus",
	"flac",
	"aac",
	"wav",
]);

export type SpeechSampleRate =
	| 8000
	| 16000
	| 22050
	| 24000
	| 32000
	| 44100
	| 48000;

// https://docs.sarvam.ai/api-reference-docs/text-to-speech/convert
export const speechOptionsSchema = lazySchema(() =>
	zodSchema(
		z
			.object({
				speaker: z
					.string()
					.transform((val) => (val === "" ? undefined : val)),
				pace: z.number().min(0.5).max(2.0),
				speech_sample_rate: z.union([
					z.literal(8000),
					z.literal(16000),
					z.literal(22050),
					z.literal(24000),
					z.literal(32000),
					z.literal(44100),
					z.literal(48000),
				]),
				output_audio_codec: outputAudioCodecSchema,
				temperature: z.number().min(0.01).max(2),
				dict_id: z.string(),
				// Reference clip for voice cloning: base64 audio (providerOptions) or raw bytes
				// (constructor settings). Without this key, zod would strip it from the options.
				ref_audio: z.union([z.string(), z.instanceof(Uint8Array)]),
			})
			.partial(),
	),
);

/**
 * Configuration settings for Sarvam Text-to-Speech API (bulbul:v3).
 */
export type SpeechSettings<
	T extends SpeechModelId = SpeechModelId,
	L extends SarvamLanguageCode = SarvamLanguageCode,
> = {
	/**
	 * The speaker voice to be used for the output audio.
	 *
	 * Pass a saved cloned voice ID (`svc-...`) to speak in your own voice. That sends the request
	 * to the voice cloning endpoint. `ref_audio` takes precedence over it when both are set.
	 *
	 * @default "shubh" for v3
	 * @default "shubh_enhi_ads" for v4
	 */
	speaker?:
		| (Includes<T, "v4"> extends true ? GetSpeakerVoicesType<L> : SpeakersType)
		| (string & {});

	/**
	 * Controls the speed of the audio. Range: `0.5 - 2.0`
	 *
	 * @default 1.0
	 * @example 0.5 (Slower speech)
	 * @example 2.0 (Faster speech)
	 */
	pace?: number;

	/**
	 * Specifies the sample rate of the output audio.
	 *
	 * @default 24000
	 */
	speech_sample_rate?: SpeechSampleRate;

	/**
	 * Specifies the audio codec for the output audio file.
	 * Different codecs offer various compression and quality characteristics.
	 */
	output_audio_codec?: z.infer<typeof outputAudioCodecSchema>;

	/**
	 * Temperature controls how much randomness and expressiveness the TTS model uses while generating speech.
	 * Lower values produce more stable and consistent output,
	 * while higher values sound more expressive but may introduce artifacts or errors.
	 *
	 * Range: `0.01 - 2`
	 * @default 0.6
	 */
	temperature?: number;

	/**
	 * The ID of a pronunciation dictionary to apply during synthesis.
	 * When provided, matching words in the input text will be replaced with their custom pronunciations before generating speech.
	 */
	dict_id?: string;

	/**
	 * A reference clip to clone the voice from, for one-off cloning without saving a voice.
	 * Pass raw audio bytes, or base64 text in `providerOptions.sarvam`.
	 *
	 * WAV recommended. Max 10 MB and 15 seconds. When set, `speaker` is ignored and the request
	 * goes to the voice cloning endpoint.
	 */
	ref_audio?: string | Uint8Array;
};

export const speechResponseSchema = lazySchema(() =>
	zodSchema(
		z.object({
			request_id: z.string().nullish(),
			audios: z.array(z.string()),
		}),
	),
);

// POST /voices/clone returns the audio as `audio_b64`. `audio` is the older name, still
// accepted for compatibility, so both are read.
export const cloneSpeechResponseSchema = lazySchema(() =>
	zodSchema(
		z.object({
			request_id: z.string().nullish(),
			audio_b64: z.string().nullish(),
			audio: z.string().nullish(),
		}),
	),
);
