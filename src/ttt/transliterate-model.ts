import type {
	LanguageModelV4,
	LanguageModelV4CallOptions,
	LanguageModelV4Content,
} from "@ai-sdk/provider";
import {
	createJsonResponseHandler,
	parseProviderOptions,
	postJsonToApi,
} from "@ai-sdk/provider-utils";
import type { SarvamConfig } from "../config";
import { sarvamFailedResponseHandler } from "../error";
import { combineSarvamHeaders } from "../utils";
import {
	type TransliterateSettings,
	transliterateResponseSchema,
	transliterateSettingsSchema,
} from "./transliterate-settings";
import { convertPromptToInput } from "./utils";

export class SarvamTransliterateModel implements LanguageModelV4 {
	readonly specificationVersion = "v4";

	readonly modelId: "unknown";
	readonly settings: TransliterateSettings;

	private readonly config: SarvamConfig;

	constructor(settings: TransliterateSettings, config: SarvamConfig) {
		this.modelId = "unknown";
		this.settings = settings;
		this.config = config;
	}

	get provider(): string {
		return this.config.provider;
	}

	get supportedUrls(): Record<string, RegExp[]> {
		return {};
	}

	private async getArgs(
		options: LanguageModelV4CallOptions & {
			stream: boolean;
		},
	) {
		const { prompt, providerOptions } = options;

		const sarvamOptions = await parseProviderOptions({
			provider: "sarvam",
			providerOptions: {
				sarvam: {
					...providerOptions?.sarvam,
					...this.settings,
				},
			},
			schema: transliterateSettingsSchema,
		});

		if (!sarvamOptions)
			throw new Error("Transliterate Settings is not provided");

		const { from = "auto", to, ...restOptions } = sarvamOptions;

		if (from !== "auto") {
			if (to !== "en-IN" && from !== "en-IN")
				if (to !== from)
					throw new Error(
						"Sarvam doesn't support Indic-Indic Transliteration yet",
					);
		}

		return {
			args: {
				input: convertPromptToInput(prompt),
				...restOptions,
				source_language_code: from,
				target_language_code: to,
				spoken_form_numerals_language: sarvamOptions.spoken_form
					? (sarvamOptions.spoken_form_numerals_language ?? "english")
					: undefined,
			},
			warnings: [],
		};
	}

	async doGenerate(
		options: LanguageModelV4CallOptions,
	): Promise<Awaited<ReturnType<LanguageModelV4["doGenerate"]>>> {
		const { args } = await this.getArgs({
			...options,
			stream: false,
		});

		const {
			responseHeaders,
			value: response,
			rawValue: rawResponse,
		} = await postJsonToApi({
			url: this.config.url({
				path: "/transliterate",
				modelId: this.modelId,
			}),
			headers: combineSarvamHeaders(this.config.headers?.(), options.headers),
			body: args,
			failedResponseHandler: sarvamFailedResponseHandler,
			successfulResponseHandler: createJsonResponseHandler(
				transliterateResponseSchema,
			),
			abortSignal: options.abortSignal,
			fetch: this.config.fetch,
		});

		const transliteratedText = response.transliterated_text ?? "";

		const content: LanguageModelV4Content[] = [
			{ type: "text", text: transliteratedText },
		];

		return {
			content,
			finishReason: {
				unified: "stop" as const,
				raw: undefined,
			},
			usage: {
				inputTokens: {
					total: undefined,
					noCache: undefined,
					cacheRead: undefined,
					cacheWrite: undefined,
				},
				outputTokens: {
					total: undefined,
					text: undefined,
					reasoning: undefined,
				},
			},
			request: {
				body: args,
			},
			response: {
				id: response.request_id ?? undefined,
				headers: responseHeaders,
				body: rawResponse,
			},
			providerMetadata: {
				sarvam: {
					request_id: response.request_id,
					source_language_code: response.source_language_code,
					transliterated_text: response.transliterated_text,
				},
			},
			warnings: [],
		};
	}

	async doStream(
		_options: LanguageModelV4CallOptions,
	): Promise<Awaited<ReturnType<LanguageModelV4["doStream"]>>> {
		throw new Error("Transliterate feature doesn't support streaming yet");
	}
}
