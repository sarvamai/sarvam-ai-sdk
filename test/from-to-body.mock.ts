/**
 * Mock-fetch check for issue #23: the translate and transliterate request
 * bodies must not carry the SDK-side `from` / `to` settings.
 *
 *   npx tsx test/from-to-body.mock.ts
 */
import { createSarvam } from "../src/index.ts";

const bodies: Record<string, unknown>[] = [];

const mockFetch = (response: unknown) => async (_url: unknown, init?: { body?: unknown }) => {
	bodies.push(JSON.parse(String(init?.body)));
	return new Response(JSON.stringify(response), {
		status: 200,
		headers: { "Content-Type": "application/json" },
	});
};

const provider = (payload: unknown) =>
	createSarvam({
		apiKey: "test-key",
		fetch: mockFetch(payload) as never,
	}) as never as {
		translation: (id: string, settings: unknown) => unknown;
		transliterate: (id: string, settings: unknown) => unknown;
	};

const prompt = [{ role: "user", content: [{ type: "text", text: "hello" }] }];

const translator = provider({ translated_text: "नमस्ते" }).translation(
	"sarvam-translate:v1",
) as { doGenerate: (o: unknown) => Promise<unknown> };

await translator.doGenerate({
	prompt,
	providerOptions: { sarvam: { from: "en-IN", to: "hi-IN" } },
});

const transliterator = provider({ transliterated_text: "namaste" }).transliterate(
	"transliterate:v1",
) as { doGenerate: (o: unknown) => Promise<unknown> };

await transliterator.doGenerate({
	prompt,
	providerOptions: { sarvam: { from: "en-IN", to: "hi-IN" } },
});

let failed = false;
for (const [index, body] of bodies.entries()) {
	const keys = Object.keys(body);
	const extra = keys.filter((k) => k === "from" || k === "to");
	console.log(`body ${index + 1} keys:`, keys.join(", "));
	if (extra.length > 0) {
		console.error(`FAIL: body ${index + 1} contains ${extra.join(", ")}`);
		failed = true;
	}
	if (!keys.includes("source_language_code") || !keys.includes("target_language_code")) {
		console.error(`FAIL: body ${index + 1} is missing the language code pair`);
		failed = true;
	}
}

if (failed) process.exit(1);
console.log("PASS: only source_language_code / target_language_code are sent");
