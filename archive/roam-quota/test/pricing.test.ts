// DeepSeek's pricing periods and next-change time, at fixed UTC instants.

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { deepSeekPeriodAt, deepSeekPricingAt, isPeakAt, nextPricingChange } from "../pricing.ts";

const at = (iso: string): number => Date.parse(iso);

describe("DeepSeek pricing schedule", () => {
	it("is peak on a weekday inside 01:00–04:00 UTC and changes at 04:00 UTC", () => {
		const now = at("2026-12-22T02:12:00Z");
		assert.equal(isPeakAt(now), true);
		assert.equal(deepSeekPeriodAt(now), "peak");
		assert.equal(nextPricingChange(now), at("2026-12-22T04:00:00Z"));
	});

	it("is off-peak at the end of a window and next peaks at 06:00 UTC", () => {
		const now = at("2026-12-22T04:00:00Z");
		assert.equal(deepSeekPeriodAt(now), "off-peak");
		assert.equal(nextPricingChange(now), at("2026-12-22T06:00:00Z"));
		assert.equal(deepSeekPeriodAt(at("2026-12-22T06:00:00Z")), "peak");
		assert.equal(deepSeekPeriodAt(at("2026-12-22T10:00:00Z")), "off-peak");
	});

	it("is off-peak after 10:00 UTC until the next weekday's 01:00 UTC", () => {
		const now = at("2026-12-22T10:00:00Z");
		assert.equal(deepSeekPeriodAt(now), "off-peak");
		assert.equal(nextPricingChange(now), at("2026-12-23T01:00:00Z"));
	});

	it("is off-peak all weekend and next peaks on Monday at 01:00 UTC", () => {
		const now = at("2026-12-26T02:00:00Z");
		assert.equal(isPeakAt(now), false);
		assert.equal(nextPricingChange(now), at("2026-12-28T01:00:00Z"));
	});

	it("treats Chinese public holidays as off-peak in full", () => {
		const now = at("2026-10-01T02:00:00Z");
		assert.equal(new Date(now).getUTCDay(), 4);
		assert.equal(isPeakAt(now), false);
		assert.equal(nextPricingChange(now), at("2026-10-08T01:00:00Z"));
	});

	it("returns the published prices and the current tier", () => {
		const pricing = deepSeekPricingAt(at("2026-12-22T02:00:00Z"));
		assert.equal(pricing.period, "peak");
		const flash = pricing.prices.find((price) => price.model === "deepseek-flash");
		assert.ok(flash !== undefined);
		assert.equal(flash.cacheHit.peak, 0.006);
		assert.equal(flash.cacheMiss.peak, 0.3);
		assert.equal(flash.output.peak, 1.2);
		const pro = pricing.prices.find((price) => price.model === "deepseek-v4-pro");
		assert.ok(pro !== undefined);
		assert.equal(pro.cacheHit.offPeak, 0.022);
		assert.equal(pro.cacheMiss.offPeak, 0.66);
		assert.equal(pro.output.offPeak, 1.98);
	});
});
