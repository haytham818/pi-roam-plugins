// DeepSeek's published pricing schedule and current rates. Peak hours are 01:00–04:00 and
// 06:00–10:00 UTC, Monday to Friday, excluding Chinese public holidays; all other hours are
// off-peak. Holiday dates follow China's official public holiday calendars (2025–2027).

import { type EpochMs, epochOf } from "@earendil-works/pi-roam/v1";
import type { DeepSeekPrice, DeepSeekPricing, PricingTier } from "./contract.ts";

const HOLIDAY_DATES = [
	// 2025
	"2025-01-01",
	"2025-01-28",
	"2025-01-29",
	"2025-01-30",
	"2025-01-31",
	"2025-02-01",
	"2025-02-02",
	"2025-02-03",
	"2025-02-04",
	"2025-04-04",
	"2025-04-05",
	"2025-04-06",
	"2025-05-01",
	"2025-05-02",
	"2025-05-03",
	"2025-05-04",
	"2025-05-05",
	"2025-05-31",
	"2025-06-01",
	"2025-06-02",
	"2025-10-01",
	"2025-10-02",
	"2025-10-03",
	"2025-10-04",
	"2025-10-05",
	"2025-10-06",
	"2025-10-07",
	"2025-10-08",
	// 2026
	"2026-01-01",
	"2026-01-02",
	"2026-01-03",
	"2026-02-15",
	"2026-02-16",
	"2026-02-17",
	"2026-02-18",
	"2026-02-19",
	"2026-02-20",
	"2026-02-21",
	"2026-02-22",
	"2026-02-23",
	"2026-04-04",
	"2026-04-05",
	"2026-04-06",
	"2026-05-01",
	"2026-05-02",
	"2026-05-03",
	"2026-05-04",
	"2026-05-05",
	"2026-06-19",
	"2026-06-20",
	"2026-06-21",
	"2026-09-25",
	"2026-09-26",
	"2026-09-27",
	"2026-10-01",
	"2026-10-02",
	"2026-10-03",
	"2026-10-04",
	"2026-10-05",
	"2026-10-06",
	"2026-10-07",
	// 2027
	"2027-01-01",
	"2027-01-02",
	"2027-01-03",
	"2027-02-05",
	"2027-02-06",
	"2027-02-07",
	"2027-02-08",
	"2027-02-09",
	"2027-02-10",
	"2027-02-11",
	"2027-02-12",
	"2027-02-13",
	"2027-04-03",
	"2027-04-04",
	"2027-04-05",
	"2027-05-01",
	"2027-05-02",
	"2027-05-03",
	"2027-05-04",
	"2027-05-05",
	"2027-06-09",
	"2027-09-15",
	"2027-10-01",
	"2027-10-02",
	"2027-10-03",
	"2027-10-04",
	"2027-10-05",
	"2027-10-06",
	"2027-10-07",
] as const;

const HOLIDAYS: ReadonlySet<string> = new Set(HOLIDAY_DATES);

/** DeepSeek's published model prices, per 1M tokens in USD (checked December 2026). */
export const DEEPSEEK_PRICES: readonly DeepSeekPrice[] = [
	{
		model: "deepseek-flash",
		cacheHit: { offPeak: 0.003, peak: 0.006 },
		cacheMiss: { offPeak: 0.15, peak: 0.3 },
		output: { offPeak: 0.6, peak: 1.2 },
	},
	{
		model: "deepseek-v4-pro",
		cacheHit: { offPeak: 0.022, peak: 0.044 },
		cacheMiss: { offPeak: 0.66, peak: 1.32 },
		output: { offPeak: 1.98, peak: 3.96 },
	},
];

/** Whether `ms` is in DeepSeek's peak pricing window. */
export function isPeakAt(ms: number): boolean {
	const date = new Date(ms);
	const day = date.getUTCDay();
	if (day === 0 || day === 6) return false;
	const dayText = date.toISOString().slice(0, 10);
	if (HOLIDAYS.has(dayText)) return false;
	const hour = date.getUTCHours();
	return (hour >= 1 && hour < 4) || (hour >= 6 && hour < 10);
}

/** The pricing tier at `ms`. */
export function deepSeekPeriodAt(ms: number): PricingTier {
	return isPeakAt(ms) ? "peak" : "off-peak";
}

/** The next moment the pricing tier changes from what it is at `ms`. */
export function nextPricingChange(ms: number): EpochMs {
	const current = isPeakAt(ms);
	let at = Math.floor(ms / 60_000) * 60_000;
	const limit = at + 62 * 24 * 60 * 60_000;
	while (at <= limit) {
		at += 60_000;
		if (isPeakAt(at) !== current) return epochOf(at);
	}
	return epochOf(at);
}

/** DeepSeek's pricing period, next change and prices at `ms`. */
export function deepSeekPricingAt(ms: number): DeepSeekPricing {
	return {
		period: deepSeekPeriodAt(ms),
		nextChangeAt: nextPricingChange(ms),
		prices: DEEPSEEK_PRICES.map((price) => ({
			model: price.model,
			cacheHit: { ...price.cacheHit },
			cacheMiss: { ...price.cacheMiss },
			output: { ...price.output },
		})),
	};
}
