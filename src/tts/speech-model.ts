import type { SpeechModelV4, SpeechModelV4CallOptions } from "@ai-sdk/provider";
import {
	createJsonResponseHandler,
	parseProviderOptions,
	postFormDataToApi,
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
	cloneSpeechResponseSchema,
	type SpeechModelId,
	type SpeechSettings,
	speechOptionsSchema,
	speechResponseSchema,
} from "./speech-settings";
import {
	buildVoiceCloningFormData,
	isVoiceCloningRequest,
} from "./voice-cloning";

interface SpeechModelConfig extends SarvamConfig {
	_internal?: {
		currentDate?: () => Date;
	};
	speech?: SpeechSettings;
}

/** What both endpoints return, after the cloning and stock responses are normalized. */
interface SpeechCallResult {
	audio: string | null | undefined;
	requestId: string | null | undefined;
	responseHeaders?: Record<string, string>;
	rawResponse?: unknown;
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

		// The reference clip is never sent as JSON. It becomes a file part on the cloning endpoint.
		const { ref_audio: refAudio, ...jsonOptions } = sarvamOptions ?? {};

		// Required request body
		const requestBody: Record<string, unknown> = {
			model: this.modelId,
			text,
			target_language_code: SarvamLanguageCodeSchema.parse(this.languageCode),
		};

		// Optional provider-specific options
		Object.entries(jsonOptions).forEach(([key, value]) => {
			if (value !== undefined && value !== null) {
				requestBody[key] = value;
			}
		});

		return {
			requestBody,
			refAudio,
			speaker: sarvamOptions?.speaker,
			warnings: [],
		};
	}

	async doGenerate(
		options: SpeechModelV4CallOptions,
	): Promise<Awaited<ReturnType<SpeechModelV4["doGenerate"]>>> {
		const currentDate = this.config._internal?.currentDate?.() ?? new Date();
		const { requestBody, refAudio, speaker, warnings } = await this.getArgs({
			...options,
			stream: false,
		});

		const headers = combineSarvamHeaders(
			this.config.headers?.(),
			options.headers,
		);
		const { audio, requestId, responseHeaders, rawResponse } =
			isVoiceCloningRequest(speaker, refAudio)
				? await this.generateWithVoiceCloning({
						options,
						requestBody,
						speaker,
						refAudio,
						headers,
					})
				: await this.generateStock({ options, requestBody, headers });

		if (audio == null) {
			throw new Error("No audio returned in response");
		}

		return {
			audio,
			warnings,
			providerMetadata: {
				sarvam: {
					request_id: requestId,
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

	/** POST /text-to-speech, with the model's stock voices. */
	private async generateStock({
		options,
		requestBody,
		headers,
	}: {
		options: SpeechModelV4CallOptions;
		requestBody: Record<string, unknown>;
		headers: Record<string, string>;
	}): Promise<SpeechCallResult> {
		const {
			value,
			responseHeaders,
			rawValue: rawResponse,
		} = await postJsonToApi({
			url: this.config.url({
				path: "/text-to-speech",
				modelId: this.modelId,
			}),
			headers,
			body: requestBody,
			failedResponseHandler: sarvamFailedResponseHandler,
			successfulResponseHandler:
				createJsonResponseHandler(speechResponseSchema),
			abortSignal: options.abortSignal,
			fetch: this.config.fetch,
		});

		return {
			audio: value.audios[0],
			requestId: value.request_id,
			responseHeaders,
			rawResponse,
		};
	}

	/** POST /voices/clone, with a saved voice (`svc-...`) or a reference clip. */
	private async generateWithVoiceCloning({
		options,
		requestBody,
		speaker,
		refAudio,
		headers,
	}: {
		options: SpeechModelV4CallOptions;
		requestBody: Record<string, unknown>;
		speaker: string | undefined;
		refAudio: string | Uint8Array | undefined;
		headers: Record<string, string>;
	}): Promise<SpeechCallResult> {
		const {
			value,
			responseHeaders,
			rawValue: rawResponse,
		} = await postFormDataToApi({
			url: this.config.url({
				path: "/voices/clone",
				modelId: this.modelId,
			}),
			headers,
			formData: buildVoiceCloningFormData(requestBody, speaker, refAudio),
			failedResponseHandler: sarvamFailedResponseHandler,
			successfulResponseHandler: createJsonResponseHandler(
				cloneSpeechResponseSchema,
			),
			abortSignal: options.abortSignal,
			fetch: this.config.fetch,
		});

		return {
			audio: value.audio_b64 ?? value.audio,
			requestId: value.request_id,
			responseHeaders,
			rawResponse,
		};
	}
}
