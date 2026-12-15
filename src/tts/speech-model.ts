import type { SpeechModelV4, SpeechModelV4CallOptions } from "@ai-sdk/provider";
import {
	createJsonResponseHandler,
	parseProviderOptions,
	postJsonToApi,
} from "@ai-sdk/provider-utils";
import {
	type SarvamConfig,
	type SarvamLanguageCode,
	SarvamLanguageCodeSchema,
} from "../config";
import { sarvamFailedResponseHandler } from "../error";
import { combineSarvamHeaders } from "../utils";
import {
	type SpeechModelId,
	type SpeechSettings,
	speechOptionsSchema,
	speechResponseSchema,
} from "./speech-settings";

interface SpeechModelConfig extends SarvamConfig {
	_internal?: {
		currentDate?: () => Date;
	};
	speech?: SpeechSettings;
}

export class SarvamSpeechModel implements SpeechModelV4 {
	readonly specificationVersion = "v4";

	get provider(): string {
		return this.config.provider;
	}

	get supportedUrls(): Record<string, RegExp[]> {
		return {};
	}

	constructor(
		readonly modelId: SpeechModelId,
		readonly languageCode: SarvamLanguageCode,
		private readonly config: SpeechModelConfig,
	) {}

	private async getArgs(
		options: SpeechModelV4CallOptions & { stream: boolean },
	) {
		const {
			text,
			voice,
			outputFormat = "wav",
			speed,
			providerOptions,
		} = options;

		// Parse provider options
		const sarvamOptions = await parseProviderOptions({
			provider: "sarvam",
			providerOptions: {
				sarvam: {
					speaker: voice,
					pace: speed,
					output_audio_codec: outputFormat,
					...providerOptions?.sarvam,
					...this.config.speech,
				},
			},
			schema: speechOptionsSchema,
		});

		// Required request body
		const requestBody: Record<string, unknown> = {
			model: this.modelId,
			text,
			target_language_code: SarvamLanguageCodeSchema.parse(this.languageCode),
		};

		// Optional provider-specific options
		if (sarvamOptions) {
			Object.entries(sarvamOptions).forEach(([key, value]) => {
				if (value !== undefined && value !== null) {
					requestBody[key] = value;
				}
			});
		}

		return {
			requestBody,
			warnings: [],
		};
	}

	async doGenerate(
		options: SpeechModelV4CallOptions,
	): Promise<Awaited<ReturnType<SpeechModelV4["doGenerate"]>>> {
		const currentDate = this.config._internal?.currentDate?.() ?? new Date();
		const { requestBody, warnings } = await this.getArgs({
			...options,
			stream: false,
		});

		const {
			value,
			responseHeaders,
			rawValue: rawResponse,
		} = await postJsonToApi({
			url: this.config.url({
				path: "/text-to-speech",
				modelId: this.modelId,
			}),
			headers: combineSarvamHeaders(this.config.headers?.(), options.headers),
			body: requestBody,
			failedResponseHandler: sarvamFailedResponseHandler,
			successfulResponseHandler:
				createJsonResponseHandler(speechResponseSchema),
			abortSignal: options.abortSignal,
			fetch: this.config.fetch,
		});

		const audio = value.audios[0];

		if (audio == null) {
			throw new Error("No audio returned in response");
		}

		return {
			audio,
			warnings,
			providerMetadata: {
				sarvam: {
					request_id: value.request_id,
				},
			},
			request: {
				body: requestBody,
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
