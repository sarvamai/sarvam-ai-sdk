import { combineHeaders, withUserAgentSuffix } from "@ai-sdk/provider-utils";
import { VERSION } from "./version";

export type Includes<
	Str extends string,
	Substr extends string,
> = Str extends `${string}${Substr}${string}` ? true : false;

// type Test1 = Includes<"typescript", "script">; // true
// type Test2 = Includes<"typescript", "java">; // false

/**
 * Merge request headers and append the `sarvam-vercel-sdk/<version>`
 * User-Agent token.
 *
 * Plain `combineHeaders` lets a later `User-Agent` replace an earlier one, so
 * the AI SDK's `ai/<version>` call header would drop any agent the app set on
 * the provider. Every `User-Agent` value is kept here, in order, before the
 * Sarvam token.
 */
export function combineSarvamHeaders(
	...headers: Array<Record<string, string | undefined> | undefined>
): Record<string, string> {
	const userAgents: string[] = [];
	const rest = headers.map((group) => {
		const copy: Record<string, string | undefined> = {};
		for (const [key, value] of Object.entries(group ?? {})) {
			if (key.toLowerCase() === "user-agent") {
				if (value) userAgents.push(value);
			} else {
				copy[key] = value;
			}
		}
		return copy;
	});

	return withUserAgentSuffix(
		{ ...combineHeaders(...rest), "user-agent": userAgents.join(" ") },
		`sarvam-vercel-sdk/${VERSION}`,
	);
}
