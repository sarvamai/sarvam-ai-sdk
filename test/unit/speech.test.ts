import { strict as assert } from "node:assert";
import test from "node:test";
import { generateSpeech } from "ai";
import { createSarvam } from "@/provider";

type Captured = {
	url: string;
	headers: Record<string, string>;
	body: unknown;
};

const STOCK_AUDIO = Buffer.from("STOCK-AUDIO").toString("base64");
const CLONE_AUDIO = Buffer.from("CLONE-AUDIO").toString("base64");
const REF_BYTES = new Uint8Array([82, 73, 70, 70]); // "RIFF"
const REF_BASE64 = Buffer.from(REF_BYTES).toString("base64");

function recordingProvider(
	response: (url: string) => Response = defaultResponse,
) {
	const calls: Captured[] = [];
	const sarvam = createSarvam({
		apiKey: "test-api-key",
		fetch: async (url, init) => {
			calls.push({
				url: String(url),
				headers: init?.headers as Record<string, string>,
				body: init?.body,
			});
			return response(String(url));
		},
	});
	return { sarvam, calls };
}

function defaultResponse(url: string): Response {
	if (url.endsWith("/voices/clone")) {
		return json({ request_id: "req-clone", audio_b64: CLONE_AUDIO });
	}
	return json({ request_id: "req-stock", audios: [STOCK_AUDIO] });
}

function json(body: unknown, status = 200): Response {
	return new Response(JSON.stringify(body), {
		status,
		headers: { "content-type": "application/json" },
	});
}

/** The cloning endpoint takes multipart form data, so unpack it for assertions. */
function formOf(call: Captured): FormData {
	assert.ok(
		call.body instanceof FormData,
		"clone request must be multipart form data",
	);
	return call.body;
}

test("a stock speaker uses JSON POST /text-to-speech and never the cloning endpoint", async () => {
	const { sarvam, calls } = recordingProvider();

	const { audio } = await generateSpeech({
		model: sarvam.speech("bulbul:v4-flash", "hi-IN", {
			speaker: "shubh_enhi_ads",
		}),
		text: "namaste",
	});

	assert.equal(calls.length, 1);
	assert.equal(calls[0].url, "https://api.sarvam.ai/text-to-speech");
	assert.deepEqual(calls[0].body && JSON.parse(String(calls[0].body)), {
		model: "bulbul:v4-flash",
		text: "namaste",
		target_language_code: "hi-IN",
		speaker: "shubh_enhi_ads",
		output_audio_codec: "wav",
	});
	assert.equal(audio.base64, STOCK_AUDIO);
});

test("a saved voice ID (svc-) routes to /voices/clone with voice_id and no speaker", async () => {
	const { sarvam, calls } = recordingProvider();

	const { audio } = await generateSpeech({
		model: sarvam.speech("bulbul:v4-flash", "hi-IN"),
		text: "namaste",
		providerOptions: { sarvam: { speaker: "svc-1234", pace: 1.2 } },
	});

	assert.equal(calls.length, 1);
	assert.equal(calls[0].url, "https://api.sarvam.ai/voices/clone");
	const form = formOf(calls[0]);
	assert.equal(form.get("voice_id"), "svc-1234");
	assert.equal(form.get("text"), "namaste");
	assert.equal(form.get("language_code"), "hi-IN");
	assert.equal(form.get("pace"), "1.2");
	assert.equal(
		form.has("speaker"),
		false,
		"speaker must not be sent to the cloning endpoint",
	);
	assert.equal(
		form.has("target_language_code"),
		false,
		"renamed to language_code",
	);
	assert.equal(form.has("ref_audio"), false);
	assert.equal(audio.base64, CLONE_AUDIO);
});

test("the API key header is still sent on the cloning endpoint", async () => {
	const { sarvam, calls } = recordingProvider();

	await generateSpeech({
		model: sarvam.speech("bulbul:v4-flash", "hi-IN"),
		text: "namaste",
		providerOptions: { sarvam: { speaker: "svc-1234" } },
	});

	assert.equal(calls[0].headers["api-subscription-key"], "test-api-key");
});

test("a base64 reference clip in providerOptions is sent as a ref_audio file part", async () => {
	const { sarvam, calls } = recordingProvider();

	await generateSpeech({
		model: sarvam.speech("bulbul:v4-flash", "hi-IN"),
		text: "namaste",
		providerOptions: { sarvam: { ref_audio: REF_BASE64 } },
	});

	assert.equal(calls[0].url, "https://api.sarvam.ai/voices/clone");
	const form = formOf(calls[0]);
	const file = form.get("ref_audio");
	assert.ok(file instanceof Blob, "ref_audio is a file part");
	assert.equal(file.type, "audio/wav");
	assert.deepEqual(new Uint8Array(await file.arrayBuffer()), REF_BYTES);
	assert.equal(form.has("voice_id"), false, "no voice_id when a clip is given");
	assert.equal(form.has("speaker"), false);
});

test("raw bytes in the constructor settings are sent as a ref_audio file part", async () => {
	const { sarvam, calls } = recordingProvider();

	await generateSpeech({
		model: sarvam.speech("bulbul:v4-flash", "hi-IN", { ref_audio: REF_BYTES }),
		text: "namaste",
	});

	const file = formOf(calls[0]).get("ref_audio");
	assert.ok(file instanceof Blob);
	assert.deepEqual(new Uint8Array(await file.arrayBuffer()), REF_BYTES);
});

test("a reference clip wins over a saved voice ID, and the voice ID is not sent", async () => {
	const { sarvam, calls } = recordingProvider();

	await generateSpeech({
		model: sarvam.speech("bulbul:v4-flash", "hi-IN"),
		text: "namaste",
		providerOptions: { sarvam: { speaker: "svc-9999", ref_audio: REF_BASE64 } },
	});

	const form = formOf(calls[0]);
	assert.ok(form.get("ref_audio") instanceof Blob);
	assert.equal(form.has("voice_id"), false);
	const sent: string[] = [];
	form.forEach((value) => {
		sent.push(String(value));
	});
	assert.ok(!sent.includes("svc-9999"), "saved voice ID must not be sent");
});

test("a reference clip in the constructor overrides one in providerOptions", async () => {
	const { sarvam, calls } = recordingProvider();

	await generateSpeech({
		model: sarvam.speech("bulbul:v4-flash", "hi-IN", { ref_audio: REF_BYTES }),
		text: "namaste",
		providerOptions: {
			sarvam: { ref_audio: Buffer.from("OTHER").toString("base64") },
		},
	});

	const file = formOf(calls[0]).get("ref_audio");
	assert.ok(file instanceof Blob);
	assert.deepEqual(new Uint8Array(await file.arrayBuffer()), REF_BYTES);
});

test("a stock request never carries ref_audio in its JSON body", async () => {
	// A clip always routes to cloning, so the stock body must never see ref_audio.
	const { sarvam, calls } = recordingProvider();

	await generateSpeech({
		model: sarvam.speech("bulbul:v3", "hi-IN", { speaker: "shubh" }),
		text: "namaste",
		providerOptions: { sarvam: { ref_audio: "" } },
	});

	assert.equal(calls[0].url, "https://api.sarvam.ai/text-to-speech");
	assert.equal(JSON.parse(String(calls[0].body)).ref_audio, undefined);
});

test("the deprecated `audio` field is read when `audio_b64` is absent", async () => {
	const { sarvam } = recordingProvider(() =>
		json({ request_id: "req-old", audio: CLONE_AUDIO }),
	);

	const { audio } = await generateSpeech({
		model: sarvam.speech("bulbul:v4-flash", "hi-IN"),
		text: "namaste",
		providerOptions: { sarvam: { speaker: "svc-1234" } },
	});

	assert.equal(audio.base64, CLONE_AUDIO);
});

test("a cloning response with no audio fails instead of returning empty audio", async () => {
	const { sarvam } = recordingProvider(() => json({ request_id: "req-empty" }));

	await assert.rejects(
		generateSpeech({
			model: sarvam.speech("bulbul:v4-flash", "hi-IN"),
			text: "namaste",
			providerOptions: { sarvam: { speaker: "svc-1234" } },
		}),
		/No audio returned in response/,
	);
});

test("a cloning API error surfaces the Sarvam error message", async () => {
	const { sarvam } = recordingProvider(() =>
		json(
			{
				error: {
					message: "voice not found",
					code: "voice_not_found",
					request_id: "r1",
				},
			},
			404,
		),
	);

	await assert.rejects(
		generateSpeech({
			model: sarvam.speech("bulbul:v4-flash", "hi-IN"),
			text: "namaste",
			providerOptions: { sarvam: { speaker: "svc-missing" } },
		}),
		/voice not found/,
	);
});
