import { z } from "zod";

/**
 * - `saaras:v3`: State-of-the-art model with 23-language support and flexible output formats.
 *   Supports multiple modes via the mode parameter: transcribe, translate, verbatim, translit, codemix.
 */
export type TranscriptionModelId = "saaras:v3" | (string & {});

export const transcriptionProviderOptionsSchema = z.object({
	mode: z
		.enum(["transcribe", "translate", "verbatim", "translit", "codemix"])
		.nullish(),
	with_timestamps: z.boolean().nullish(),
	language_hints: z.array(z.string()).nullish(),
});

export type TranscriptionSettings<
	// biome-ignore lint/correctness/noUnusedVariables: <For Future Models>
	T extends TranscriptionModelId = TranscriptionModelId,
> = {
	/**
	 * Mode of operation.
	 *
	 * @default "transcribe"
	 *
	 * @description
	 * - `transcribe`: Standard transcription in the original language, `output`: Text in source language
	 * - `translate`: Transcribe and translate to English, `output`: English text
	 * - `verbatim`: Word-for-word transcription including filler words and repetitions, `output`: Verbatim text in source language
	 * - `translit`: Transcribe and transliterate to Roman script, `output`: Romanized text
	 * - `codemix`: Transcribe code-mixed speech (e.g., Hindi-English) naturally, `output`: Code-mixed text
	 */
	mode?: "transcribe" | "translate" | "verbatim" | "translit" | "codemix";
	/**
	 * Chunk-level timestamp support.
	 * Provides start and end times for each segment of text.
	 * Useful for subtitle alignment and audio navigation.
	 */
	with_timestamps?: boolean;
	/**
	 * Languages the audio is likely in, e.g. `["hi-IN", "en-IN"]`.
	 *
	 * A hint, not a filter: the model keeps its own pick and moves to a listed
	 * language only when that language is a very close second. Supported only
	 * by `saaras:v4` with automatic language detection (`languageCode` unset
	 * or `"unknown"`) — any other model or a pinned language returns a `400`.
	 */
	language_hints?: string[];
};

export const transcriptionResponseSchema = z.object({
	request_id: z.string().nullish(),
	transcript: z.string(),
	language_code: z.string().nullish(),
	language_probability: z.number().nullish(),
	/** Whether `language_hints` changed the transcript language. Absent when no hints were sent. */
	hint_applied: z.boolean().nullish(),
	timestamps: z
		.object({
			words: z.array(z.string()),
			start_time_seconds: z.array(z.number()),
			end_time_seconds: z.array(z.number()),
		})
		.nullish(),
	diarized_transcript: z
		.object({
			entries: z.array(
				z.object({
					end_time_seconds: z.number(),
					start_time_seconds: z.number(),
					transcript: z.string(),
					speaker_id: z.string(),
				}),
			),
		})
		.nullish(),
});
