import { strict as assert } from "node:assert";
import test from "node:test";
import { generateText } from "ai";
import { convertToChatMessages } from "@/chat/convert-to-chat-messages";
import { createSarvam } from "@/provider";

// 1x1 PNG
const PNG_BASE64 =
	"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC";
const PNG_BYTES = Uint8Array.from(Buffer.from(PNG_BASE64, "base64"));
const PNG_DATA_URI = `data:image/png;base64,${PNG_BASE64}`;

type Captured = { url: string; body: Record<string, unknown> };

function recordingProvider() {
	const calls: Captured[] = [];
	const sarvam = createSarvam({
		apiKey: "test-api-key",
		fetch: async (url, init) => {
			calls.push({ url: String(url), body: JSON.parse(String(init?.body)) });
			return new Response(
				JSON.stringify({
					choices: [
						{
							index: 0,
							finish_reason: "stop",
							message: { role: "assistant", content: "ok" },
						},
					],
					usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
				}),
				{ headers: { "content-type": "application/json" } },
			);
		},
	});
	return { sarvam, calls };
}

function userContent(call: Captured | undefined) {
	const messages = call?.body.messages as Array<{
		role: string;
		content: unknown;
	}>;
	return messages.filter((m) => m.role === "user").map((m) => m.content);
}

test("an image is sent as an image_url part with a base64 data URI", async () => {
	const { sarvam, calls } = recordingProvider();

	await generateText({
		model: sarvam("gemma4"),
		messages: [
			{
				role: "user",
				content: [
					{ type: "text", text: " What is in this image? " },
					{ type: "file", data: PNG_BYTES, mediaType: "image/png" },
				],
			},
		],
	});

	assert.deepEqual(userContent(calls[0]), [
		[
			{ type: "text", text: "What is in this image?" },
			{ type: "image_url", image_url: { url: PNG_DATA_URI } },
		],
	]);
});

test("base64 strings, data URLs and several images are accepted", async () => {
	const { sarvam, calls } = recordingProvider();

	await generateText({
		model: sarvam("qwen38-27b"),
		messages: [
			{
				role: "user",
				content: [
					{ type: "text", text: "Compare them." },
					{ type: "file", data: PNG_BASE64, mediaType: "image/png" },
					{ type: "file", data: new URL(PNG_DATA_URI), mediaType: "image/png" },
					{ type: "image", image: PNG_BYTES },
				],
			},
		],
	});

	const image = { type: "image_url", image_url: { url: PNG_DATA_URI } };
	assert.deepEqual(userContent(calls[0]), [
		[{ type: "text", text: "Compare them." }, image, image, image],
	]);
});

test("a remote image URL is downloaded and inlined, never sent as a link", async () => {
	const { sarvam, calls } = recordingProvider();
	const downloads: Array<{ url: string; isUrlSupportedByModel: boolean }> = [];

	await generateText({
		model: sarvam("glm5.3-flash"),
		// The AI SDK downloads every URL the model does not support itself.
		experimental_download: async (requests) =>
			requests.map(({ url, isUrlSupportedByModel }) => {
				downloads.push({ url: url.toString(), isUrlSupportedByModel });
				return { data: PNG_BYTES, mediaType: "image/png" };
			}),
		messages: [
			{
				role: "user",
				content: [
					{ type: "text", text: "Describe it." },
					{
						type: "file",
						data: new URL("https://images.example.com/pixel.png"),
						mediaType: "image/png",
					},
				],
			},
		],
	});

	assert.deepEqual(downloads, [
		{
			url: "https://images.example.com/pixel.png",
			isUrlSupportedByModel: false,
		},
	]);
	assert.deepEqual(userContent(calls[0]), [
		[
			{ type: "text", text: "Describe it." },
			{ type: "image_url", image_url: { url: PNG_DATA_URI } },
		],
	]);
});

test("a bare 'image' media type is resolved from the bytes", async () => {
	const { sarvam, calls } = recordingProvider();

	await generateText({
		model: sarvam("deepseekv4.1-flash-1017"),
		messages: [
			{
				role: "user",
				content: [{ type: "file", data: PNG_BYTES, mediaType: "image" }],
			},
		],
	});

	assert.deepEqual(userContent(calls[0]), [
		[{ type: "image_url", image_url: { url: PNG_DATA_URI } }],
	]);
});

test("text-only messages are still sent as plain strings", async () => {
	const { sarvam, calls } = recordingProvider();

	await generateText({ model: sarvam("gemma4"), prompt: "  hi  " });

	assert.deepEqual(userContent(calls[0]), ["hi"]);
});

test("non-image files are refused", async () => {
	const { sarvam } = recordingProvider();

	await assert.rejects(
		generateText({
			model: sarvam("gemma4"),
			messages: [
				{
					role: "user",
					content: [
						{
							type: "file",
							data: Uint8Array.from([37, 80, 68, 70]),
							mediaType: "application/pdf",
						},
					],
				},
			],
		}),
		/application\/pdf/,
	);
});

test("a non-text part without a file is refused", () => {
	assert.throws(
		() =>
			convertToChatMessages([
				{
					role: "user",
					content: [{ type: "image", image: PNG_BYTES } as never],
				},
			]),
		/Unsupported content part type: image/,
	);
});
