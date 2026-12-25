import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createSarvam } from "@/provider";

const wav = readFileSync(new URL("../transcript-test.wav", import.meta.url));

for (const [format, audio] of [
	["Uint8Array", new Uint8Array(wav)],
	["base64", wav.toString("base64")],
] as const) {
	test(`transcription uploads the original WAV bytes for ${format} input`, async () => {
		const sarvam = createSarvam({
			apiKey: "test",
			fetch: async (_url, init) => {
				const body = init?.body;
				assert.ok(body instanceof FormData);
				const file = body.get("file");
				assert.ok(file instanceof Blob);
				assert.equal(file.type, "audio/wav");
				const uploaded = Buffer.from(await file.arrayBuffer());
				assert.equal(uploaded.length, wav.length);
				assert.ok(uploaded.equals(wav));
				return Response.json({ transcript: "hello" });
			},
		});
		await sarvam.transcription("saaras:v4", "hi-IN").doGenerate({
			audio,
			mediaType: "audio/wav",
		});
	});
}
