---
name: sarvam-ai-sdk-speech
description: >-
  Speech-to-text and text-to-speech with the sarvam-ai-sdk provider — the
  transcribe() Saaras models and generateSpeech() Bulbul models, language
  codes, bulbul v4-flash persona speaker IDs vs v3 short names, codecs,
  sample rates, cloned voices (svc- IDs and reference clips), and the
  REST-only 30s STT limit. Use this when an AI SDK v7 app needs to transcribe
  audio or synthesize Indic speech through Sarvam.
license: Apache-2.0
metadata:
  author: sarvam-ai
  version: "1.0"
---

# Speech with sarvam-ai-sdk (Saaras STT + Bulbul TTS)

Both endpoints are exposed through their AI SDK primitives. This package is **REST-only** for speech: no batch jobs, WebSocket streaming, or diarization — use the raw `sarvamai` SDK for those.

## Speech-to-text — `transcribe`

```ts
import { sarvam } from "sarvam-ai-sdk";
import { transcribe } from "ai";
import { readFile } from "node:fs/promises";

const { text, language, segments, durationInSeconds } = await transcribe({
  model: sarvam.transcription("saaras:v4", "en-IN"),
  audio: await readFile("./audio.wav"),
});

console.log(text);
```

- `sarvam.transcription(modelId, languageCode?, settings?)` — `languageCode` defaults to `"unknown"` (auto-detect).
- `audio` accepts a `Buffer`/`Uint8Array`/`ArrayBuffer`/`Blob`. `mediaType` is inferred when not a `Blob`.
- `segments` is populated from the diarized transcript when present.

Settings (constructor 3rd arg, or `providerOptions.sarvam`):

```ts
sarvam.transcription("saaras:v4", "hi-IN", {
  mode: "transcribe",     // "transcribe" | "translate" | "verbatim" | "translit" | "codemix"
  with_timestamps: true,
  keyterms: ["Sarvam", "New Delhi"], // saaras:v4 only, up to 50 terms, 64 chars each
});
```

## Text-to-speech — `generateSpeech`

```ts
import { sarvam } from "sarvam-ai-sdk";
import { generateSpeech } from "ai";
import { writeFile } from "node:fs/promises";

const { audio } = await generateSpeech({
  model: sarvam.speech("bulbul:v4-flash", "hi-IN", {
    speaker: "aparna_hi_customer",
  }),
  text: "नमस्ते, आप कैसे हैं?",
});

await writeFile("./out.wav", Buffer.from(audio.base64, "base64"));
```

Settings (constructor 3rd arg, or `providerOptions.sarvam`): `speaker`, `pace` (0.5–2.0), `speech_sample_rate`, `output_audio_codec`, `temperature` (0.01–2), `dict_id`, `ref_audio` (see Cloned voices). The AI SDK call options `voice`, `speed`, and `outputFormat` map onto `speaker`, `pace`, and `output_audio_codec`.

### Cloned voices

Two ways to speak in a cloned voice. Both send the request to `POST /voices/clone` (multipart form data) instead of `POST /text-to-speech`.

```ts
// 1. A saved cloned voice. The ID starts with "svc-". Pass it as the voice or speaker.
await generateSpeech({
  model: sarvam.speech("bulbul:v4-flash", "hi-IN"),
  text: "नमस्ते",
  voice: "svc-3f2a1c9e-...",
});

// 2. A one-off clone from a reference clip. Raw bytes in the constructor settings...
await generateSpeech({
  model: sarvam.speech("bulbul:v4-flash", "hi-IN", { ref_audio: wavBytes }),
  text: "नमस्ते",
});

// ...or base64 text in providerOptions.sarvam.
await generateSpeech({
  model: sarvam.speech("bulbul:v4-flash", "hi-IN"),
  text: "नमस्ते",
  providerOptions: { sarvam: { ref_audio: wavBase64 } },
});
```

Routing rules, applied per call:

- `ref_audio` set → cloning endpoint, with the clip as the `ref_audio` file part. The speaker is ignored.
- Else speaker starts with `svc-` → cloning endpoint, with `voice_id`.
- Else → stock `/text-to-speech`, unchanged.
- A clip and a `svc-` voice together → the clip wins, and the voice ID is not sent (the endpoint takes one or the other).
- Precedence follows the usual order: built-in < `providerOptions.sarvam` < constructor settings. A constructor `ref_audio` therefore overrides one in `providerOptions`, and every call on that model clones.

Limits: the clip is WAV recommended, max 10 MB and 15 s. Text is max 1,000 characters on cloning (2,500 on stock). The cloning response returns the audio as `audio_b64`; the older `audio` field is read as a fallback. The result is the same `audio.base64` as stock calls.

## Gotchas

| Gotcha | Detail |
|--------|--------|
| **REST STT caps at ~30s** | The `transcribe` path is the `/speech-to-text` REST endpoint. Longer audio needs the Batch API from the raw `sarvamai` SDK — this provider can't do it. |
| **`keyterms` is `saaras:v4`-only** | Passing it with `saaras:v3` is a hard 400. Max 50 terms, 64 chars each. |
| **v4 speakers are persona IDs** | `bulbul:v4-flash` needs `voice_language_style` IDs (`aparna_hi_customer`, `simran_en_customer`, `shubh_enhi_ads`). v3 short names (`shubh`, `priya`, `ishita`) return 400 on v4. |
| **Speaker must match the model** | A v3 short name on a v4 model, or a v4 persona on `bulbul:v3`, both 400. Set `speaker` explicitly with the model. Saved `svc-` voices are exempt: they go to the cloning endpoint, which does not take a speaker name. |
| **Clips and `svc-` voices use another endpoint** | `ref_audio` or an `svc-` speaker sends the request to `/voices/clone`, not `/text-to-speech`. The 2,500-character stock limit does not apply; the cloning limit is 1,000 characters. |
| **Clip limits** | Max 10 MB and 15 s. Over the limit, the API rejects the request. Trim the clip client-side if you need a guarantee. |
| **Set the model explicitly** | Omitting `model` (i.e. passing a bare string) selects `bulbul:v3` upstream. New integrations should set `"bulbul:v4-flash"`. |
| **Malayalam / Odia have no v4 personas** | Use `sarvam.speech("bulbul:v3", "ml-IN", { speaker: … })` for `ml-IN` and `od-IN`. |
| **Audio is base64** | `generateSpeech` returns base64 in `audio.base64`. Decode before writing to disk; writing the raw string produces an unplayable file. |
| **Codec / sample rate** | `output_audio_codec` supports `wav`, `mp3`, plus `linear16`/`mulaw`/`alaw`/`opus`/`flac`/`aac` in the schema. `speech_sample_rate` accepts `8000`, `16000`, `22050`, `24000`, `32000`, `44100`, `48000`. |
| **Use native script** | Romanized Indic text degrades TTS quality. Write Indic words in native script; keep English loanwords in Latin (`"आपका order confirm हो गया है"`). |

## Docs

- [STT overview](https://docs.sarvam.ai/api/api-guides-tutorials/speech-to-text/overview)
- [TTS overview](https://docs.sarvam.ai/api/api-guides-tutorials/text-to-speech/overview)
- [Bulbul voices](https://docs.sarvam.ai/api/api-guides-tutorials/text-to-speech/voices)
- [AI SDK speech](https://ai-sdk.dev/docs/ai-sdk-core/speech)
