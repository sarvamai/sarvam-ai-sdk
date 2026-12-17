import { wrapLanguageModel } from "ai";
import { createSarvam, sarvam as rawSarvam } from "../src";

export const sarvam = createSarvam({
	// @ts-expect-error
	fetch: (input: RequestInfo, init?: RequestInit) => {
		const headers = new Headers(init?.headers);
		for (const name of ["authorization", "api-subscription-key"]) {
			if (headers.has(name)) headers.set(name, "<redacted>");
		}
		console.log("Fetch called with:", input, { ...init, headers });
		// throw new Error("Stop");
		return fetch(input, init);
	},
});

const sarvamWrapped = wrapLanguageModel({
	model: rawSarvam("sarvam-105b"),
	middleware: [],
});
