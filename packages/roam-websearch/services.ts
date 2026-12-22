// The two web search APIs: Exa (`api.exa.ai`) and Tavily (`api.tavily.com`). Keys are only placed in request headers
// here and never logged, returned or put in an error message.

import type { SearchProvider, SearchResult } from "./contract.ts";

/** A failure with a stable code the tool turns into a sentence, and a plain-English message. */
export class SearchServiceError extends Error {
	readonly code: string;

	constructor(code: string, message: string) {
		super(message);
		this.name = "SearchServiceError";
		this.code = code;
	}
}

const TIMEOUT_MS = 20_000;
const USER_AGENT = "pi-roam-websearch/0.1.0";
const SNIPPET_MAX = 600;

/** The provider names as people read them. */
export const PROVIDER_LABEL: Readonly<Record<SearchProvider, string>> = {
	exa: "Exa",
	tavily: "Tavily",
};

/** A request's signal: the caller's own plus our network timeout. */
export function requestSignal(caller?: AbortSignal): AbortSignal {
	const timeout = AbortSignal.timeout(TIMEOUT_MS);
	return caller === undefined ? timeout : AbortSignal.any([caller, timeout]);
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function recordOf(value: unknown, provider: string, what: string): Record<string, unknown> {
	if (!isRecord(value)) throw new SearchServiceError("bad-response", `${provider} returned no ${what}.`);
	return value;
}

function textOf(value: unknown): string {
	return typeof value === "string" ? value.trim() : "";
}

function dateText(value: unknown): string | null {
	const text = textOf(value);
	return text.length > 0 ? text : null;
}

function errorDetail(body: string): string {
	const text = body.trim();
	if (text.length === 0) return "";
	try {
		const parsed: unknown = JSON.parse(text);
		if (isRecord(parsed)) {
			const error = parsed.error;
			if (isRecord(error) && typeof error.message === "string") return error.message.slice(0, 200);
			const detail = parsed.detail;
			if (isRecord(detail) && typeof detail.message === "string") return detail.message.slice(0, 200);
			if (typeof parsed.message === "string") return parsed.message.slice(0, 200);
			if (typeof parsed.detail === "string") return parsed.detail.slice(0, 200);
		}
	} catch {
		// Not JSON: fall through to the text snippet.
	}
	if (text.startsWith("<")) return "";
	return text.replace(/\s+/g, " ").slice(0, 200);
}

async function requestJson(
	provider: SearchProvider,
	url: string,
	init: RequestInit,
	signal: AbortSignal,
): Promise<unknown> {
	const name = PROVIDER_LABEL[provider];
	let response: Response;
	try {
		response = await fetch(url, { ...init, signal });
	} catch (error) {
		const reason = error instanceof Error && error.message.length > 0 ? error.message : "network error";
		throw new SearchServiceError("network", `${name} could not be reached: ${reason}`);
	}
	if (!response.ok) {
		const body = await response.text().catch(() => "");
		const detail = errorDetail(body);
		const suffix = detail.length > 0 ? `: ${detail}` : "";
		const code =
			response.status === 401 || response.status === 403 ? "auth" : response.status === 429 ? "rate-limit" : "http";
		throw new SearchServiceError(code, `${name} request failed (HTTP ${response.status})${suffix}.`);
	}
	try {
		return (await response.json()) as unknown;
	} catch {
		throw new SearchServiceError("bad-response", `${name} returned a response that isn't JSON.`);
	}
}

function resultOf(provider: SearchProvider, value: unknown): SearchResult {
	const name = PROVIDER_LABEL[provider];
	const row = recordOf(value, name, "result");
	const url = textOf(row.url);
	if (url.length === 0) throw new SearchServiceError("bad-response", `${name} returned a result without a URL.`);
	const title = textOf(row.title) || url;
	const snippet = snippetOf(provider, row).slice(0, SNIPPET_MAX);
	const published = dateText(provider === "exa" ? row.publishedDate : row.published_date);
	return { title, url, snippet, published };
}

function snippetOf(provider: SearchProvider, row: Record<string, unknown>): string {
	const summary = textOf(row.summary);
	if (summary.length > 0) return summary;
	const text = textOf(row.text) || textOf(row.content);
	if (text.length > 0) return text;
	const highlights = row.highlights;
	if (provider === "exa" && Array.isArray(highlights)) {
		return highlights
			.map((part) => textOf(part))
			.filter((part) => part.length > 0)
			.join(" ");
	}
	return "";
}

function resultsOf(provider: SearchProvider, body: unknown): SearchResult[] {
	const name = PROVIDER_LABEL[provider];
	const root = recordOf(body, name, "response");
	if (!Array.isArray(root.results)) throw new SearchServiceError("bad-response", `${name} returned no results list.`);
	return root.results.map((row) => resultOf(provider, row));
}

/** Searches the web with Exa's search API. */
export async function fetchExaSearch(
	apiKey: string,
	query: string,
	count: number,
	signal: AbortSignal,
): Promise<SearchResult[]> {
	const body = await requestJson(
		"exa",
		"https://api.exa.ai/search",
		{
			method: "POST",
			headers: {
				"x-api-key": apiKey,
				"content-type": "application/json",
				accept: "application/json",
				"user-agent": USER_AGENT,
			},
			body: JSON.stringify({
				query,
				numResults: count,
				contents: { text: { maxCharacters: SNIPPET_MAX } },
			}),
		},
		signal,
	);
	return resultsOf("exa", body);
}

/** Searches the web with Tavily's search API. */
export async function fetchTavilySearch(
	apiKey: string,
	query: string,
	count: number,
	signal: AbortSignal,
): Promise<SearchResult[]> {
	const body = await requestJson(
		"tavily",
		"https://api.tavily.com/search",
		{
			method: "POST",
			headers: {
				authorization: `Bearer ${apiKey}`,
				"content-type": "application/json",
				accept: "application/json",
				"user-agent": USER_AGENT,
			},
			body: JSON.stringify({
				query,
				max_results: count,
				search_depth: "basic",
				include_answer: false,
			}),
		},
		signal,
	);
	return resultsOf("tavily", body);
}

/** A failure as one sentence the model reads, naming the provider and the fix where there is one. */
export function describeSearchError(provider: SearchProvider, error: unknown): string {
	const name = PROVIDER_LABEL[provider];
	if (error instanceof SearchServiceError) {
		switch (error.code) {
			case "auth":
				return `${name} rejected the API key. Ask the Pi's owner to save a valid key in Pi Settings under Web search.`;
			case "rate-limit":
				return `${name} is rate limiting requests; try again later.`;
			case "network":
				return `${name} could not be reached. Check the network and try again.`;
			default:
				return error.message;
		}
	}
	return error instanceof Error ? error.message : String(error);
}
