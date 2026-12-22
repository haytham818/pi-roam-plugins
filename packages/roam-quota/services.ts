// The two upstream quota APIs. Keys are only placed in request headers here and never logged.

import { type EpochMs, epochOf } from "@earendil-works/pi-roam/v1";
import type { BalanceRow, DeepSeekBalance, OpenCodeUsage, UsageMeter } from "./contract.ts";

/** A failure with a stable code the page translates and a plain-English fallback. */
export class ServiceError extends Error {
	readonly code: string;

	constructor(code: string, message: string) {
		super(message);
		this.name = "ServiceError";
		this.code = code;
	}
}

const TIMEOUT_MS = 15_000;
const USER_AGENT = "pi-roam-quota/0.1.0";

/** A request's signal: the caller's own plus our network timeout. */
export function requestSignal(caller?: AbortSignal): AbortSignal {
	const timeout = AbortSignal.timeout(TIMEOUT_MS);
	return caller === undefined ? timeout : AbortSignal.any([caller, timeout]);
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function recordOf(value: unknown, service: string, what: string): Record<string, unknown> {
	if (!isRecord(value)) throw new ServiceError("bad-response", `${service} returned no ${what}.`);
	return value;
}

function errorDetail(body: string): string {
	const text = body.trim();
	if (text.length === 0) return "";
	try {
		const parsed: unknown = JSON.parse(text);
		if (isRecord(parsed)) {
			const error = parsed.error;
			if (isRecord(error) && typeof error.message === "string") return error.message.slice(0, 200);
			if (typeof parsed.message === "string") return parsed.message.slice(0, 200);
		}
	} catch {
		// Not JSON: fall through to the text snippet.
	}
	if (text.startsWith("<")) return "";
	return text.replace(/\s+/g, " ").slice(0, 200);
}

async function requestJson(service: string, url: string, apiKey: string, signal: AbortSignal): Promise<unknown> {
	let response: Response;
	try {
		response = await fetch(url, {
			headers: {
				Authorization: `Bearer ${apiKey}`,
				Accept: "application/json",
				"User-Agent": USER_AGENT,
			},
			signal,
		});
	} catch (error) {
		const reason = error instanceof Error && error.message.length > 0 ? error.message : "network error";
		throw new ServiceError("network", `${service} could not be reached: ${reason}`);
	}
	if (!response.ok) {
		const body = await response.text().catch(() => "");
		const detail = errorDetail(body);
		const suffix = detail.length > 0 ? `: ${detail}` : "";
		const code =
			response.status === 401 || response.status === 403 ? "auth" : response.status === 429 ? "rate-limit" : "http";
		throw new ServiceError(code, `${service} request failed (HTTP ${response.status})${suffix}.`);
	}
	try {
		return (await response.json()) as unknown;
	} catch {
		throw new ServiceError("bad-response", `${service} returned a response that isn't JSON.`);
	}
}

function meterOf(value: unknown, what: string): UsageMeter {
	const raw = recordOf(value, "OpenCode Go", what);
	if (typeof raw.percent !== "number" || !Number.isFinite(raw.percent)) {
		throw new ServiceError("bad-response", `OpenCode Go returned no percent for ${what}.`);
	}
	let resetsAt: EpochMs | null = null;
	if (typeof raw.resetsAt === "string") {
		const parsed = Date.parse(raw.resetsAt);
		if (Number.isFinite(parsed)) resetsAt = epochOf(parsed);
	}
	return {
		status: typeof raw.status === "string" && raw.status.length > 0 ? raw.status : "ok",
		percent: raw.percent,
		resetsAt,
	};
}

/** Fetches OpenCode Go's 5-hour, weekly and monthly usage meters. */
export async function fetchOpenCodeUsage(apiKey: string, signal: AbortSignal): Promise<OpenCodeUsage> {
	const body = await requestJson("OpenCode Go", "https://opencode.ai/inference/go/v1/usage", apiKey, signal);
	const usage = recordOf(recordOf(body, "OpenCode Go", "response").usage, "OpenCode Go", "usage");
	return {
		rolling: meterOf(usage.rolling, "the 5-hour limit"),
		weekly: meterOf(usage.weekly, "the weekly limit"),
		monthly: meterOf(usage.monthly, "the monthly limit"),
	};
}

function stringValue(value: unknown, service: string, field: string): string {
	if (typeof value === "string") return value;
	if (typeof value === "number" && Number.isFinite(value)) return String(value);
	throw new ServiceError("bad-response", `${service} returned no ${field}.`);
}

/** Fetches DeepSeek's account balance. */
export async function fetchDeepSeekBalance(apiKey: string, signal: AbortSignal): Promise<DeepSeekBalance> {
	const body = recordOf(
		await requestJson("DeepSeek", "https://api.deepseek.com/user/balance", apiKey, signal),
		"DeepSeek",
		"response",
	);
	if (typeof body.is_available !== "boolean") {
		throw new ServiceError("bad-response", "DeepSeek returned no availability flag.");
	}
	if (!Array.isArray(body.balance_infos)) {
		throw new ServiceError("bad-response", "DeepSeek returned no balance list.");
	}
	const balances: BalanceRow[] = body.balance_infos.map((value) => {
		const row = recordOf(value, "DeepSeek", "balance entry");
		return {
			currency: stringValue(row.currency, "DeepSeek", "currency"),
			total: stringValue(row.total_balance, "DeepSeek", "total balance"),
			granted: stringValue(row.granted_balance, "DeepSeek", "granted balance"),
			toppedUp: stringValue(row.topped_up_balance, "DeepSeek", "topped-up balance"),
		};
	});
	return { isAvailable: body.is_available, balances };
}
