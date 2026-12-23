<a href="https://github.com/sarvamai/sarvam-ai-sdk">
    <img alt="cover" src="https://github.com/sarvamai/sarvam-ai-sdk/blob/master/cover.png?raw=true" />
</a>

# AI SDK - Sarvam Provider

The **[Sarvam provider](https://docs.sarvam.ai/api/integration/vercel-ai-sdk)** for the [AI SDK](https://v7.ai-sdk.dev/docs)
contains language model support for the Sarvam chat completion, Text-to-Speech and Speech-to-Text APIs.

## Setup

The **[Sarvam](http://sarvam.ai)** provider is available in the `sarvam-ai-sdk` module. You can install it with

```bash
npm i sarvam-ai-sdk ai@7
```

> [!WARNING]
> This package only works with Vercel AI-SDK v7, not v8. Make sure to install `ai@7` in your project.

### Version Compatibility

| Sarvam AI SDK Version | Vercel AI SDK Version |
|-----------------------|-----------------------|
| 0.5.x (beta)			| 8.x.x (beta)			|
| 0.4.x (current)		| 7.x.x (current)		|
| 0.3.x 				| 6.x.x 				|
| 0.2.x					| 5.x.x					|
| 0.1.x					| 4.x.x					|

## Provider Instance

You can import the default provider instance `sarvam` from `sarvam-ai-sdk`:

```ts
import { sarvam } from "sarvam-ai-sdk";
```

Create `.env` file with API key from **[Sarvam Dashboard](https://dashboard.sarvam.ai/)**
```bash
SARVAM_API_KEY="your_api_key"
```

## Example

```ts
import { sarvam } from "sarvam-ai-sdk";
import { generateText } from "ai";

const { text } = await generateText({
	model: sarvam("sarvam-105b", {
		reasoning_effort: "low",
	}),
	prompt: "Translate this to malayalam: 'Keep cooking, guys'",
});

console.log(text); // പാചകം തുടരൂ, സുഹൃത്തുക്കളേ
```

## Chat Completion

Chat requests use the OpenAI-compatible `/v2` endpoint (`https://api.sarvam.ai/v2/chat/completions`) by default. It serves `sarvam-105b`, `sarvam-105b-conversations`, `glm5.3`, `glm5.3-flash`, `gemma4`, `qwen38-27b`, `deepseekv4.1-flash-1017`, and `deepseekv4.1-flash-1017-interactive`:

```ts
import { sarvam } from "sarvam-ai-sdk";
import { generateText } from "ai";

const { text } = await generateText({
	model: sarvam("glm5.3", { reasoning_effort: "high" }),
	prompt: "Explain quantum computing in one sentence.",
});
```

`reasoning_effort` accepts `"none"`, `"low"`, `"medium"`, `"high"`, and `"max"`. Supported values vary by model: `glm5.3` and `glm5.3-flash` accept `low`, `high`, and `max` (they reject `"none"` and `"medium"`, so don't pass the AI SDK `reasoning: "medium"` option to them); `deepseekv4.1-flash-1017` and `deepseekv4.1-flash-1017-interactive` accept `low`, `high`, and `max`; `sarvam-105b` accepts `low`, `medium`, and `high`; `gemma4` answers directly by default and reasons when you set `low`, `high`, or `max`; `qwen38-27b` reasons by default, and the levels don't change how much it thinks; `sarvam-105b-conversations` accepts the field but ignores it. `"none"` turns reasoning off on `sarvam-105b`, both DeepSeek models, and `qwen38-27b`. The AI SDK `reasoning` call option works too.

`wiki_grounding` is only available on the legacy `/v1` endpoint. On `/v2` (the default) it is dropped with an `unsupported` warning. `n` must be `1`; Sarvam rejects values above 1 with a 400, so send separate requests for more completions.

### Image input

`gemma4`, `glm5.3-flash`, `deepseekv4.1-flash-1017`, `deepseekv4.1-flash-1017-interactive`, and `qwen38-27b` accept images. Pass them as file parts; the provider sends them as base64 data URIs, and the AI SDK downloads remote image URLs first because the API accepts only inline images:

```ts
import { readFile } from "node:fs/promises";

const { text } = await generateText({
	model: sarvam("gemma4"),
	messages: [
		{
			role: "user",
			content: [
				{ type: "text", text: "What is in this image?" },
				{ type: "file", data: await readFile("photo.png"), mediaType: "image/png" },
			],
		},
	],
});
```

To use the legacy `/v1` endpoint, which serves only `sarvam-105b` and `sarvam-105b-conversations`, set `version: "v1"`:

```ts
sarvam("sarvam-105b", { version: "v1" });
```

### Upgrading from 0.4.7

0.4.8 changes the default chat endpoint from `/v1` to `/v2`. If you relied on the old default, pass `version: "v1"` to keep using the legacy endpoint. The Provisioned Throughput model IDs `kimi-k3.1-pro` and `deepseekv4-pro` are no longer part of the `OpenWeightModelId` type or `OpenWeightModelInfo`; they are still accepted as strings when your organisation has them enabled.

Every request appends `sarvam-vercel-sdk/<version>` to the `User-Agent` header, after any `User-Agent` you set in `headers` and the AI SDK's own `ai/<version>` token.

## Text-to-Speech

```ts
import { sarvam } from "sarvam-ai-sdk";
import { generateSpeech } from "ai";
import { writeFile } from "fs/promises";

const { audio } = await generateSpeech({
	model: sarvam.speech("bulbul:v3", "ml-IN"),
	text: "പാചകം തുടരൂ, സുഹൃത്തുക്കളേ",
});

const audioBuffer = Buffer.from(audio.base64, "base64");
await writeFile("./src/transcript-test.wav", audioBuffer);
```

### Cloned voices

Speak in a voice you cloned on Sarvam, either by saved voice ID or from a reference clip:

```ts
// A saved cloned voice. IDs start with "svc-".
await generateSpeech({
	model: sarvam.speech("bulbul:v4-flash", "hi-IN"),
	text: "नमस्ते",
	voice: "svc-3f2a1c9e-...",
});

// A one-off clone from a reference clip (WAV recommended, max 10 MB and 15 s).
await generateSpeech({
	model: sarvam.speech("bulbul:v4-flash", "hi-IN", { ref_audio: wavBytes }),
	text: "नमस्ते",
});
```

A saved voice ID or a reference clip sends the request to Sarvam's voice cloning endpoint. A reference clip wins when both are set. Cloned voices allow up to 1,000 characters of text. See the [speech skill](skills/sarvam-ai-sdk-speech/SKILL.md) for every setting.

## Speech-to-Text

```ts
import { sarvam } from "sarvam-ai-sdk";
import { transcribe } from "ai";
import { readFile } from "fs/promises";

const { text } = await transcribe({
	model: sarvam.transcription("saaras:v4", "en-IN"),
	audio: await readFile("./src/transcript-test.wav"),
});

console.log(text); // Pachakam thudaroo, suhruthukkale.
```

## Translation

> NB: Only translates `prompt` and `role:user` messages, not `role:system` not `role:assistant`.

```ts
import { sarvam } from "sarvam-ai-sdk";
import { generateText } from "ai";

const result = await generateText({
	model: sarvam.translation("mayura:v1", {
		from: "ml-IN",
		to: "en-IN",
	}),
	prompt: "ഇതൊക്കെ ശ്രദ്ധിക്കണ്ടേ അംബാനെ?",
});

console.log(result.text); // Shouldn't we be careful about this, Ambane?
```

## Transliterate

> NB: Only transliterates `prompt` and `role:user` messages, not `role:system` not `role:assistant`.

```ts
import { sarvam } from "sarvam-ai-sdk";
import { generateText } from "ai";

const result = await generateText({
	model: sarvam.transliterate({
		to: "ml-IN",
		from: "en-IN", // optional
	}),
	prompt: "eda mone, happy alle?",
});

console.log(result.text); // എടാ മോനെ, ഹാപ്പി അല്ലേ?
```

## Language Identification

> NB: Only identifies `prompt` and `role:user` messages, not `role:system` not `role:assistant`.

```ts
import { sarvam } from "sarvam-ai-sdk";
import { generateText } from "ai";

const result = await generateText({
	model: sarvam.languageIdentification(),
	prompt: "ബുദ്ധിയാണ് സാറേ ഇവൻ്റെ മെയിൻ",
});

console.log(result.text); // ml-IN
```

## Decision Models

Answers choice, score, and yes/no questions about one input with calibrated probabilities and generates no text.

> NB: Supports `choice`, `score`, and `boolean` questions. `box` questions and image parts in `state` are not supported.

```ts
import { experimental_decide as decide } from "ai";
import { sarvam } from "sarvam-ai-sdk";

const { answers } = await decide({
	model: sarvam.decisionModel("sarvam-prism"),
	state: "അയ്യോ, എൻ്റെ പൈസ ആരോ അടിച്ചു കൊണ്ടു പോയേ",
	questions: {
		department: {
			type: "choice",
			instructions: "Which team should handle this?",
			criteria: {
				billing: "Payments or invoices",
				sales: "New business enquiries",
				technical: "Bugs or outages",
			},
		},
		severity: {
			type: "score",
			instructions: "Rate the severity.",
			criteria: ["trivial", "minor", "moderate", "major", "critical"],
		},
		urgent: {
			type: "boolean",
			instructions: "Is this urgent and revenue-impacting?",
		},
	},
});

console.log(answers.department.choice); // "billing"
console.log(answers.severity.score); // 2.301...
console.log(answers.urgent.probability); // 0.768...
```

## Tool Calling

```ts
import { z } from "zod";
import { generateText, tool } from "ai";
import { sarvam } from "sarvam-ai-sdk";

const result = await generateText({
	model: sarvam("sarvam-105b"),
	tools: {
		weather: tool({
			description: "Get the weather in a location",
			inputSchema: z.object({
				location: z.string(),
			}),
			execute: async ({ location }) => ({
				location,
				temperature: 72 + Math.floor(Math.random() * 21) - 10,
			}),
		}),
	},
	instructions: "Your are a helpful AI",
	prompt: "കൊച്ചിയിലെ കാലാവസ്ഥ എന്താണ്?",
});

console.log(result.toolResults);
```

## Generating Structured Outputs

```ts
import { z } from "zod";
import { sarvam } from "sarvam-ai-sdk";
import { generateText, Output } from "ai";

const { output } = await generateText({
	model: sarvam("sarvam-105b", {
		experimental_json_mode: true, // to enable direct JSON mode
		reasoning_effort: "none", // to reduce inference time
	}),
	output: Output.object({
		name: "Recipe",
		description: "A recipe with a name, ingredients and steps",
		schema: z.object({
			recipe: z.object({
				name: z.string(),
				ingredients: z.array(z.string()),
				steps: z.array(z.string()),
			}),
		}),
	}),
	prompt: "Generate a South Indian recipe, in Malayalam",
});

console.log(output);
```

## EVE Agents

Build durable agents with Vercel's Eve Framework.

```ts
import { simulateStreamingMiddleware, wrapLanguageModel } from "ai";
import { defineAgent } from "eve";
import { sarvam } from "sarvam-ai-sdk";
import { SarvamChatModelInfo } from "sarvam-ai-sdk/info";

const model = wrapLanguageModel({
	model: sarvam("sarvam-105b"),
	middleware: simulateStreamingMiddleware(),
});

export default defineAgent({
	model,
	modelContextWindowTokens: SarvamChatModelInfo["sarvam-105b"].context_window,
});
```

## All APIs

```ts
import { sarvam, createSarvam } from "sarvam-ai-sdk";

// Override `SARVAM_API_KEY` using
createSarvam({ apiKey: "your_api_key" })

// Text-to-Text + Chat Completion
sarvam("sarvam-105b-conversations");
sarvam("glm5.3");
sarvam.languageModel("sarvam-105b", {
	version: "v1", // legacy endpoint; defaults to "v2"
});

// Text-to-Text + Transliteration
sarvam.transliterate({ to: "ml-IN", from: "en-IN" });

// Text-to-Text + Translation
sarvam.translation("mayura:v1", { from: "en-IN", to: "ml-IN" });

// Text-to-Text + Language identification
sarvam.languageIdentification();

// State-to-Decision + Probabilities score
sarvam.decisionModel("sarvam-prism");

// Text-to-Speech
sarvam.speech("bulbul:v3", "ml-IN");
sarvam.speech("bulbul:v4-flash", "hi-IN", { 
	speaker: "shubh_enhi_companion"
});

// Speech-to-Text
sarvam.transcription("saaras:v4");
```

## Documentation

- [Sarvam provider documentation](https://docs.sarvam.ai/api/integration/vercel-ai-sdk)
- [Sarvam API documentation](https://docs.sarvam.ai)
- [AI-SDK documentation](https://ai-sdk.dev/docs/foundations/providers-and-models) 
- [Sarvam AI-SDK Provider](https://ai-sdk.dev/providers/community-providers/sarvam) 
- [Eve agent configuration](https://eve.dev/docs/agent-config)
