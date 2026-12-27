import assert from "node:assert/strict";
import http from "node:http";
import type { LanguageModelV3StreamPart } from "@ai-sdk/provider";
import { createSarvam } from "../../src";

type SseHandler = (res: http.ServerResponse) => void;

function writeSse(res: http.ServerResponse, data: unknown) {
	res.write(`data: ${JSON.stringify(data)}\n\n`);
}

function contentChunk(content: string) {
	return {
		id: "chatcmpl-1",
		created: 1700000000,
		model: "sarvam-105b",
		choices: [
			{
				index: 0,
				delta: { content },
				finish_reason: null,
			},
		],
	};
}

function finishChunk(finishReason: string) {
	return {
		id: "chatcmpl-1",
		choices: [{ index: 0, delta: {}, finish_reason: finishReason }],
	};
}

function toolCallChunk(argumentsDelta: string) {
	return {
		id: "chatcmpl-1",
		created: 1700000000,
		model: "sarvam-105b",
		choices: [
			{
				index: 0,
				delta: {
					tool_calls: [
						{
							index: 0,
							id: "call_1",
							type: "function",
							function: {
								name: "weather",
								arguments: argumentsDelta,
							},
						},
					],
				},
				finish_reason: null,
			},
		],
	};
}

async function collectStream(handler: SseHandler) {
	const server = http.createServer((_req, res) => {
		res.writeHead(200, { "content-type": "text/event-stream" });
		handler(res);
	});

	await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
	const address = server.address();
	assert.ok(address && typeof address !== "string");

	try {
		const sarvam = createSarvam({
			baseURL: `http://127.0.0.1:${address.port}`,
			apiKey: "test-key",
		});
		const { stream } = await sarvam("sarvam-105b").doStream({
			prompt: [
				{
					role: "user",
					content: [{ type: "text", text: "hi" }],
				},
			],
		});

		const parts: LanguageModelV3StreamPart[] = [];
		let streamError: unknown;
		try {
			for await (const part of stream) {
				parts.push(part);
			}
		} catch (error) {
			streamError = error;
		}
		return { parts, streamError };
	} finally {
		server.closeAllConnections();
		await new Promise<void>((resolve) => server.close(() => resolve()));
	}
}

function getFinish(parts: LanguageModelV3StreamPart[]) {
	const finish = parts.find((part) => part.type === "finish");
	assert.ok(finish && finish.type === "finish");
	return finish;
}

// A clean HTTP EOF before any finish_reason must surface an error, not a
// successful finish with finishReason "other".
{
	const { parts, streamError } = await collectStream((res) => {
		writeSse(res, contentChunk("hello"));
		res.end();
	});

	assert.equal(streamError, undefined);
	assert.ok(
		parts.some((part) => part.type === "error"),
		"expected an error part when the stream ends without a finish_reason",
	);
	assert.equal(getFinish(parts).finishReason.unified, "error");
}

// [DONE] is not completion metadata; it must still produce the truncation error.
{
	const { parts, streamError } = await collectStream((res) => {
		writeSse(res, contentChunk("hello"));
		res.write("data: [DONE]\n\n");
		res.end();
	});

	assert.equal(streamError, undefined);
	assert.ok(
		parts.some((part) => part.type === "error"),
		"expected an error part when [DONE] arrives without a finish_reason",
	);
	assert.equal(getFinish(parts).finishReason.unified, "error");
}

// An API error chunk followed by a clean EOF must report exactly one error and
// finish with an error reason.
{
	const { parts, streamError } = await collectStream((res) => {
		writeSse(res, {
			error: { message: "boom", code: "bad_request" },
		});
		res.end();
	});

	assert.equal(streamError, undefined);
	assert.equal(
		parts.filter((part) => part.type === "error").length,
		1,
		"API error chunk should produce exactly one error part",
	);
	assert.equal(getFinish(parts).finishReason.unified, "error");
}

// A usage-only final chunk after a valid finish_reason must complete normally.
{
	const { parts, streamError } = await collectStream((res) => {
		writeSse(res, contentChunk("hello"));
		writeSse(res, finishChunk("stop"));
		writeSse(res, {
			id: "chatcmpl-1",
			choices: [],
			x_sarvam: {
				usage: { prompt_tokens: 3, completion_tokens: 2 },
			},
		});
		res.end();
	});

	assert.equal(streamError, undefined);
	assert.equal(
		parts.some((part) => part.type === "error"),
		false,
		"usage-only final chunk should not emit an error part",
	);
	const finish = getFinish(parts);
	assert.equal(finish.finishReason.unified, "stop");
	assert.equal(finish.usage.inputTokens.total, 3);
	assert.equal(finish.usage.outputTokens.total, 2);
}

// Truncation halfway through tool-call arguments must error and no complete
// tool-call part is emitted.
{
	const { parts, streamError } = await collectStream((res) => {
		writeSse(res, toolCallChunk('{"loc'));
		res.end();
	});

	assert.equal(streamError, undefined);
	assert.ok(
		parts.some((part) => part.type === "error"),
		"expected an error part for a truncated tool call",
	);
	assert.equal(getFinish(parts).finishReason.unified, "error");
	assert.equal(
		parts.some((part) => part.type === "tool-call"),
		false,
		"truncated tool call must not emit a complete tool-call part",
	);
}

// Valid non-stop finish reasons, including unknown non-null reasons, must not
// be mistaken for truncation.
for (const [rawReason, unifiedReason] of [
	["length", "length"],
	["tool_calls", "tool-calls"],
	["weird_reason", "other"],
] as const) {
	const { parts, streamError } = await collectStream((res) => {
		writeSse(res, contentChunk("hello"));
		writeSse(res, finishChunk(rawReason));
		res.end();
	});

	assert.equal(streamError, undefined);
	assert.equal(
		parts.some((part) => part.type === "error"),
		false,
		`finish_reason ${rawReason} should not emit an error part`,
	);
	const finish = getFinish(parts);
	assert.equal(finish.finishReason.unified, unifiedReason);
	assert.equal(finish.finishReason.raw, rawReason);
}

// A transport error is distinct from a clean EOF: it must reject the stream
// rather than going through the missing-finish-reason flush path.
{
	const { parts, streamError } = await collectStream((res) => {
		writeSse(res, contentChunk("hello"));
		res.write("", () => res.destroy(new Error("boom")));
	});

	assert.ok(streamError, "expected a transport error to reject the stream");
	assert.equal((streamError as Error).name, "AI_APICallError");
	assert.equal(
		parts.some((part) => part.type === "finish"),
		false,
		"transport error should not emit a finish part",
	);
}

console.log("stream-premature-close: PASS");
