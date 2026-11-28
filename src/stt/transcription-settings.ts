import { z } from "zod";

/**
 * - `saaras:v4`: Latest and recommended model (23-language support, key terms, word-level
 *   timestamps). Supports multiple modes via the mode parameter: transcribe, translate,
 *   verbatim, translit, codemix.
 * - `saaras:v3`: Previous model, still available. No key terms and no word-level timestamps.
 */
export type TranscriptionModelId = "saaras:v3" | "saaras:v4" | (string & {});

export const transcriptionProviderOptionsSchema = z.object({
	mode: z
		.enum(["transcribe", "translate", "verbatim", "translit", "codemix"])
		.nullish(),
	with_timestamps: z.boolean().nullish(),
	timestamp_granularity: z.enum(["segment", "word"]).nullish(),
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
	 * Legacy chunk-level timestamp support.
	 * Provides start and end times for each segment of text in a `timestamps` object of
	 * parallel lists. Superseded by `timestamp_granularity` and due to be deprecated.
	 */
	with_timestamps?: boolean;
	/**
	 * Timestamp format to return.
	 * - `segment`: a `segments` list, one entry per audio chunk. Works on every model and mode.
	 * - `word`: a `words` list, one entry per word (a word that could not be timed has
	 *   `null` start and end). Supported by `saaras:v4` only, in `transcribe`, `codemix`,
	 *   `verbatim` and `translit` — any other model or mode returns a `400`.
	 */
	timestamp_granularity?: "segment" | "word";
};

export const transcriptionResponseSchema = z.object({
	request_id: z.string().nullish(),
	transcript: z.string(),
	language_code: z.string().nullish(),
	language_probability: z.number().nullish(),
	timestamps: z
		.object({
			words: z.array(z.string()),
			start_time_seconds: z.array(z.number()),
			end_time_seconds: z.array(z.number()),
		})
		.nullish(),
	words: z
		.array(
			z.object({
				text: z.string(),
				start: z.number().nullish(),
				end: z.number().nullish(),
			}),
		)
		.nullish(),
	segments: z
		.array(
			z.object({
				text: z.string(),
				start: z.number().nullish(),
				end: z.number().nullish(),
			}),
		)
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
