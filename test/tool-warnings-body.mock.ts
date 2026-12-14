/**
 * Mock-fetch check for issue #22: the request body must not carry
 * `toolWarnings`, which is SDK-internal.
 *
 *   npx tsx test/tool-warnings-body.mock.ts
 */
import { createSarvam } from "../src/index.ts";

const bodies: Record<string, unknown>[] = [];

const mockFetch = async (_url: unknown, init?: { body?: unknown }) => {
	bodies.push(JSON.parse(String(init?.body)));
	return new Response(
		JSON.stringify({
			id: "x",
			choices: [
				{
					index: 0,
					finish_reason: "stop",
					message: { role: "assistant", content: "hi" },
				},
			],
			usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
		}),
		{ status: 200, headers: { "Content-Type": "application/json" } },
	);
};

const provider = createSarvam({
	apiKey: "test-key",
	fetch: mockFetch as never,
});

const model = (provider as never as {
	chat: (id: string, settings: unknown) => unknown;
}).chat("sarvam-105b", {}) as {
	doGenerate: (options: unknown) => Promise<{ warnings?: unknown[] }>;
};

await model.doGenerate({
	prompt: [{ role: "user", content: [{ type: "text", text: "hi" }] }],
	tools: [
		{
			type: "function",
			name: "lookup",
			description: "look something up",
			inputSchema: { type: "object", properties: {}, additionalProperties: false },
		},
	],
});

const body = bodies[0] ?? {};
const leaked = Object.keys(body).filter((k) => k === "toolWarnings");

console.log("request body keys:", Object.keys(body).join(", "));

if (leaked.length > 0) {
	console.error(`FAIL: request body contains ${leaked.join(", ")}`);
	process.exit(1);
}
console.log("PASS: toolWarnings is not sent to the API");
