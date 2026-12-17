import {
	type LanguageModelV4FilePart,
	type LanguageModelV4Prompt,
	UnsupportedFunctionalityError,
} from "@ai-sdk/provider";
import {
	convertToBase64,
	detectMediaType,
	getTopLevelMediaType,
	isFullMediaType,
} from "@ai-sdk/provider-utils";
import { getToolResultContent } from "./prepare-tools";
import type {
	SarvamChatPrompt,
	SarvamContentPart,
	SarvamMessageToolCall,
} from "./types";

/**
 * Sarvam's image models (`gemma4`, `glm5.3-flash`, `deepseekv4.1-flash-1017`,
 * `deepseekv4.1-flash-1017-interactive`, `qwen38-27b`) take images as OpenAI-style `image_url` parts holding a base64
 * data URI. Remote URLs are refused by the API, so the model reports no
 * supported URLs and the AI SDK downloads them before they reach this point.
 */
function convertImagePart(part: LanguageModelV4FilePart): SarvamContentPart {
	if (getTopLevelMediaType(part.mediaType) !== "image")
		throw new UnsupportedFunctionalityError({
			functionality: `File content parts with media type ${part.mediaType}`,
		});

	const { data } = part;
	switch (data.type) {
		case "data": {
			const mediaType = isFullMediaType(part.mediaType)
				? part.mediaType
				: (detectMediaType({ data: data.data, topLevelType: "image" }) ??
					"image/jpeg");
			return {
				type: "image_url",
				image_url: {
					url: `data:${mediaType};base64,${convertToBase64(data.data)}`,
				},
			};
		}
		case "url": {
			if (data.url.protocol === "data:")
				return { type: "image_url", image_url: { url: data.url.toString() } };
			throw new UnsupportedFunctionalityError({
				functionality:
					"Image URLs: Sarvam accepts images only as base64 data, so pass the image bytes",
			});
		}
		default:
			throw new UnsupportedFunctionalityError({
				functionality: `Image content parts of type ${data.type}`,
			});
	}
}

export function convertToChatMessages(
	prompt: LanguageModelV4Prompt,
): SarvamChatPrompt {
	const messages: SarvamChatPrompt = [];

	for (const message of prompt) {
		switch (message.role) {
			case "system": {
				messages.push({ role: "system", content: message.content });
				break;
			}

			case "user": {
				// A message with an image is sent as one message with content parts,
				// so the text and the images it refers to stay together.
				if (message.content.some((part) => part.type === "file")) {
					const content: SarvamContentPart[] = [];
					for (const part of message.content) {
						if (part.type === "text") {
							const text = part.text.trim();
							if (text) content.push({ type: "text", text });
						} else {
							content.push(convertImagePart(part));
						}
					}
					messages.push({ role: "user", content });
					break;
				}

				for (const part of message.content) {
					if (part.type !== "text")
						throw new UnsupportedFunctionalityError({
							functionality: `Unsupported content part type: ${part.type}`,
						});
					const content = part.text.trim();

					if (content)
						messages.push({
							role: "user",
							content,
						});
				}

				break;
			}

			case "assistant": {
				let text = "";
				const toolCalls: SarvamMessageToolCall[] = [];

				for (const part of message.content) {
					switch (part.type) {
						case "text": {
							text += part.text;
							break;
						}
						case "tool-call": {
							toolCalls.push({
								id: part.toolCallId,
								type: "function",
								function: {
									name: part.toolName,
									arguments:
										typeof part.input === "string"
											? part.input
											: JSON.stringify(part.input),
								},
							});
							break;
						}
						case "tool-result": {
							// Tool results are handled separately in the tool role
							break;
						}
					}
				}

				messages.push({
					role: "assistant",
					content: text,
					tool_calls: toolCalls.length > 0 ? toolCalls : undefined,
				});

				break;
			}

			case "tool": {
				for (const part of message.content) {
					if (part.type === "tool-result") {
						messages.push({
							role: "tool",
							tool_call_id: part.toolCallId,
							content: getToolResultContent(part.output),
						});
					}
				}
				break;
			}

			default: {
				const _exhaustiveCheck: never = message;
				throw new Error(`Unsupported role: ${_exhaustiveCheck}`);
			}
		}
	}

	return messages;
}
