/**
 * Mock-fetch check for streamed usage (issue #20).
 *
 * Runs without an API key: the provider is given a fetch that replays the SSE
 * frames the live API sends, with `usage` on the top-level of the final chunk.
 *
 *   npx tsx test/stream-usage.mock.ts
 */
import { createSarvam } from "../src/index.ts";

const frames = [
	`data: {"id":"chunk-1","model":"sarvam-105b","choices":[{"index":0,"delta":{"content":"ok"},"finish_reason":null}]}\n\n`,
	// The final chunk carries usage at the top level, with no choices.
	`data: {"id":"chunk-2","model":"sarvam-105b","choices":[],"usage":{"prompt_tokens":11,"completion_tokens":7,"total_tokens":18}}\n\n`,
	"data: [DONE]\n\n",
];

const mockFetch = async () =>
	new Response(frames.join(""), {
		status: 200,
		headers: { "Content-Type": "text/event-stream" },
	});

const provider = createSarvam({
	apiKey: "test-key",
	fetch: mockFetch as never,
});

const model = (provider as never as {
	chat: (id: string, settings: unknown) => unknown;
}).chat("sarvam-105b", {}) as {
	doStream: (options: unknown) => Promise<{ stream: ReadableStream<unknown> }>;
};

const { stream } = await model.doStream({
	prompt: [{ role: "user", content: [{ type: "text", text: "hi" }] }],
});

let finish: { usage?: Record<string, { total?: number }> } | undefined;
for await (const part of stream as AsyncIterable<{
	type: string;
	usage?: Record<string, { total?: number }>;
}>) {
	if (part.type === "finish") finish = part;
}

const input = finish?.usage?.inputTokens?.total;
const output = finish?.usage?.outputTokens?.total;

console.log("usage from stream:", { input, output });

if (input !== 11 || output !== 7) {
	console.error(`FAIL: expected input=11 output=7, got ${input}/${output}`);
	process.exit(1);
}
console.log("PASS: streamed usage is populated");
