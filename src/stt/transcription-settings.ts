import { z } from "zod";

/**
 * - `saaras:v4`: Latest model — 23-language support plus Global English, keyterm
 *   prompting, and word-level timestamps (`timestamp_granularity: "word"`).
 * - `saaras:v3`: State-of-the-art model with 23-language support and flexible output formats.
 *   Supports multiple modes via the mode parameter: transcribe, translate, verbatim, translit, codemix.
 */
export type TranscriptionModelId = "saaras:v4" | "saaras:v3" | (string & {});

export const transcriptionProviderOptionsSchema = z.object({
	mode: z
		.enum(["transcribe", "translate", "verbatim", "translit", "codemix"])
		.nullish(),
	/**
	 * @deprecated Use `timestamp_granularity` instead. Returns the older
	 * `timestamps` object with three parallel lists (words, start_time_seconds,
	 * end_time_seconds), one entry per audio chunk that can hold several sentences.
	 */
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
	 * Chunk-level timestamp support in the older format.
	 * Provides start and end times for each segment of text.
	 * Useful for subtitle alignment and audio navigation.
	 *
	 * @deprecated Use `timestamp_granularity` instead. Will be deprecated soon.
	 */
	with_timestamps?: boolean;
	/**
	 * Which timestamps to return, as `{ text, start, end }` objects in seconds.
	 *
	 * - `word`: adds a `words` list with one entry per word. Supported only by
	 *   `saaras:v4`, in the `transcribe`, `codemix`, `verbatim` and `translit`
	 *   modes — any other model or mode returns a `400`.
	 * - `segment`: adds a `segments` list with one entry per chunk of audio,
	 *   which can hold several sentences. A REST request usually returns a
	 *   single segment covering the whole clip.
	 *
	 * @example "word"
	 */
	timestamp_granularity?: "segment" | "word";
};

export const transcriptionResponseSchema = z.object({
	request_id: z.string().nullish(),
	transcript: z.string(),
	language_code: z.string().nullish(),
	language_probability: z.number().nullish(),
	/** @deprecated Older segment format; use `words` or `segments`. */
	timestamps: z
		.object({
			words: z.array(z.string()),
			start_time_seconds: z.array(z.number()),
			end_time_seconds: z.array(z.number()),
		})
		.nullish(),
	/** Word-level timestamps — present only with `timestamp_granularity: "word"`. */
	words: z
		.array(
			z.object({
				text: z.string(),
				start: z.number().nullish(),
				end: z.number().nullish(),
			}),
		)
		.nullish(),
	/** Segment-level timestamps — present only with `timestamp_granularity: "segment"`. */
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
