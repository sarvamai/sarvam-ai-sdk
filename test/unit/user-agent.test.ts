import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import test from "node:test";
import { generateText } from "ai";
import { createSarvam } from "@/provider";
import { combineSarvamHeaders } from "@/utils";
import { VERSION } from "@/version";

const chatResponse = () =>
	new Response(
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

function capture(headers?: Record<string, string>) {
	const seen: string[] = [];
	const sarvam = createSarvam({
		apiKey: "test-api-key",
		headers,
		fetch: async (_url, init) => {
			seen.push(new Headers(init?.headers).get("user-agent") ?? "");
			return chatResponse();
		},
	});
	return { sarvam, seen };
}

test("VERSION matches package.json", () => {
	const pkg = JSON.parse(readFileSync("package.json", "utf8"));
	assert.equal(VERSION, pkg.version);
});

test("chat requests carry the sarvam-vercel-sdk User-Agent token", async () => {
	const { sarvam, seen } = capture();
	await generateText({ model: sarvam("glm5.3"), prompt: "hi" });

	assert.equal(seen.length, 1);
	assert.match(seen[0], /(^| )ai\/\d/);
	assert.match(seen[0], new RegExp(` sarvam-vercel-sdk/${VERSION}( |$)`));
});

test("an app User-Agent set on the provider is kept", async () => {
	const { sarvam, seen } = capture({ "User-Agent": "my-app/1.0" });
	await generateText({ model: sarvam("glm5.3"), prompt: "hi" });

	assert.match(seen[0], /^my-app\/1\.0 ai\/\d/);
	assert.match(seen[0], /sarvam-vercel-sdk\//);
});

test("combineSarvamHeaders merges headers case-insensitively", () => {
	const headers = combineSarvamHeaders(
		{ Authorization: "Bearer k", "User-Agent": "a/1" },
		{ "user-agent": "b/2", "x-extra": "1" },
		undefined,
	);
	assert.equal(headers.authorization, "Bearer k");
	assert.equal(headers["x-extra"], "1");
	assert.equal(headers["user-agent"], `a/1 b/2 sarvam-vercel-sdk/${VERSION}`);
});
