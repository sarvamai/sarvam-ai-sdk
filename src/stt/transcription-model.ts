import type {
	TranscriptionModelV4,
	TranscriptionModelV4CallOptions,
	TranscriptionModelV4Result,
} from "@ai-sdk/provider";
import {
	convertBase64ToUint8Array,
	createJsonResponseHandler,
	parseProviderOptions,
	postFormDataToApi,
} from "@ai-sdk/provider-utils";
import { z } from "zod";
import {
	type MoreSarvamLanguageCode,
	MoreSarvamLanguageCodeSchema,
	type SarvamConfig,
	type SarvamLanguageCode,
	SarvamLanguageCodeSchema,
} from "../config";
import { sarvamFailedResponseHandler } from "../error";
import { combineSarvamHeaders } from "../utils";
import {
	type TranscriptionModelId,
	type TranscriptionSettings,
	transcriptionProviderOptionsSchema,
	transcriptionResponseSchema,
} from "./transcription-settings";

// https://docs.sarvam.ai/api-reference-docs/speech-to-text/transcribe
interface TranscriptionModelConfig extends SarvamConfig {
	_internal?: {
		currentDate?: () => Date;
	};
	transcription?: TranscriptionSettings;
}

export class SarvamTranscriptionModel implements TranscriptionModelV4 {
	readonly specificationVersion = "v4";

	constructor(
		readonly modelId: TranscriptionModelId,
		readonly languageCode:
			| SarvamLanguageCode
			| MoreSarvamLanguageCode
			| "unknown",
		private readonly config: TranscriptionModelConfig,
	) {}

	get provider(): string {
		return this.config.provider;
	}

	get supportedUrls(): Record<string, RegExp[]> {
		return {};
	}

	private async getArgs(
		options: TranscriptionModelV4CallOptions & { stream: boolean },
	) {
		const { audio, mediaType, providerOptions } = options;

		const sarvamOptions = await parseProviderOptions({
			provider: "sarvam",
			providerOptions: {
				sarvam: {
					...providerOptions?.sarvam,
					...this.config.transcription,
				},
			},
			schema: transcriptionProviderOptionsSchema,
		});

		const formData = new FormData();

		// Required parameters
		formData.append("model", this.modelId);
		formData.append(
			"language_code",
			z
				.union([
					SarvamLanguageCodeSchema,
					MoreSarvamLanguageCodeSchema,
					z.literal("unknown"),
				])
				.parse(this.languageCode),
		);

		const bytes =
			typeof audio === "string" ? convertBase64ToUint8Array(audio) : audio;
		const blob =
			bytes instanceof Blob ? bytes : new Blob([bytes], { type: mediaType });
		formData.append("file", blob);

		if (sarvamOptions) {
			Object.entries(sarvamOptions).forEach(([key, value]) => {
				if (value !== undefined && value !== null) {
					formData.append(
						key,
						Array.isArray(value) ? JSON.stringify(value) : String(value),
					);
				}
			});
		}

		return {
			formData,
			warnings: [],
		};
	}

	async doGenerate(
		options: TranscriptionModelV4CallOptions,
	): Promise<Awaited<ReturnType<TranscriptionModelV4["doGenerate"]>>> {
		const currentDate = this.config._internal?.currentDate?.() ?? new Date();
		const { formData, warnings } = await this.getArgs({
			...options,
			stream: false,
		});

		const {
			value: response,
			responseHeaders,
			rawValue: rawResponse,
		} = await postFormDataToApi({
			url: this.config.url({
				path: "/speech-to-text",
				modelId: this.modelId,
			}),
			headers: combineSarvamHeaders(this.config.headers?.(), options.headers),
			formData,
			failedResponseHandler: sarvamFailedResponseHandler,
			successfulResponseHandler: createJsonResponseHandler(
				transcriptionResponseSchema,
			),
			abortSignal: options.abortSignal,
			fetch: this.config.fetch,
		});

		let segments: TranscriptionModelV4Result["segments"] = [];

		if (response.diarized_transcript)
			segments = response.diarized_transcript.entries.map((e) => ({
				text: e.transcript,
				speakerId: e.speaker_id,
				startSecond: e.start_time_seconds,
				endSecond: e.end_time_seconds,
			}));
		else if (response.timestamps) {
			segments = response.timestamps.words.flatMap((text, i) => [
				{
					text,
					startSecond: response.timestamps?.start_time_seconds[i] ?? 0,
					endSecond: response.timestamps?.end_time_seconds[i] ?? 0,
				},
			]);
		}

		return {
			text: response.transcript,
			segments,
			language: response.language_code ?? undefined,
			durationInSeconds:
				response.timestamps?.end_time_seconds[
					response.timestamps.end_time_seconds.length - 1
				] ?? undefined,
			warnings,
			providerMetadata: {
				sarvam: {
					request_id: response.request_id,
					transcript: response.transcript,
					language_code: response.language_code,
					language_probability: response.language_probability,
				},
			},
			response: {
				timestamp: currentDate,
				modelId: this.modelId,
				headers: responseHeaders,
				body: rawResponse,
			},
		};
	}
}
