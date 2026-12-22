// The roam-quota public contract: the two supported services, their connection settings and
// the dashboard the page reads. API keys never come back through any answer.

import {
	arr,
	bool,
	EpochMs,
	lit,
	method,
	nul,
	num,
	obj,
	oneOf,
	opt,
	Server,
	type Static,
	str,
	union,
} from "@earendil-works/pi-roam/v1";
import { ProviderId } from "@earendil-works/pi-roam/v1/providers";
import { roamQuotaPlugin } from "./plugin.ts";

export { messages } from "./messages.ts";

/** The services this plugin shows right now. */
export const Service = oneOf("opencode-go", "deepseek");
export type Service = Static<typeof Service>;

/** Where a service's key comes from: a Roam model provider (the first matching one or a chosen one), or a key stored in Pi's vault. */
export const SourceMode = oneOf("auto", "provider", "manual");
export type SourceMode = Static<typeof SourceMode>;

/** The app id of the quota page. */
export const QuotaApp = roamQuotaPlugin.app("app");

/** The built-in Roam provider kind of each service. */
export const SERVICE_PROVIDER_KINDS: Readonly<Record<Service, string>> = {
	"opencode-go": "pi.providers.opencode-go",
	deepseek: "pi.providers.deepseek",
};

/** The pi-ai provider id of each service, as `ModelProvider.info.providerType` gives it. */
export const SERVICE_PROVIDER_TYPES: Readonly<Record<Service, string>> = {
	"opencode-go": "opencode-go",
	deepseek: "deepseek",
};

/** One connection's public state: never its API key. */
export const ConnectionView = obj({
	service: Service,
	mode: SourceMode,
	provider: union([ProviderId, nul()]),
	providerName: str(),
	manualKey: bool(),
	updatedAt: EpochMs,
});
export type ConnectionView = Static<typeof ConnectionView>;

/** One usage meter of OpenCode Go (rolling 5-hour, weekly, monthly). */
export const UsageMeter = obj({
	status: str(),
	percent: num(),
	resetsAt: union([EpochMs, nul()]),
});
export type UsageMeter = Static<typeof UsageMeter>;

/** OpenCode Go's three usage limits. */
export const OpenCodeUsage = obj({
	rolling: UsageMeter,
	weekly: UsageMeter,
	monthly: UsageMeter,
});
export type OpenCodeUsage = Static<typeof OpenCodeUsage>;

/** OpenCode Go's usage answer: the meters, not configured, or an error. */
export const OpenCodeResult = union([
	obj({ kind: lit("ok"), usage: OpenCodeUsage, fetchedAt: EpochMs }),
	obj({ kind: lit("not-configured"), code: str(), message: str() }),
	obj({ kind: lit("error"), code: str(), message: str() }),
]);
export type OpenCodeResult = Static<typeof OpenCodeResult>;

/** One currency of a DeepSeek account's balance. */
export const BalanceRow = obj({
	currency: str(),
	total: str(),
	granted: str(),
	toppedUp: str(),
});
export type BalanceRow = Static<typeof BalanceRow>;

/** DeepSeek's current balance. */
export const DeepSeekBalance = obj({
	isAvailable: bool(),
	balances: arr(BalanceRow),
});
export type DeepSeekBalance = Static<typeof DeepSeekBalance>;

/** DeepSeek's balance answer: the balance, not configured, or an error. */
export const DeepSeekResult = union([
	obj({ kind: lit("ok"), balance: DeepSeekBalance, fetchedAt: EpochMs }),
	obj({ kind: lit("not-configured"), code: str(), message: str() }),
	obj({ kind: lit("error"), code: str(), message: str() }),
]);
export type DeepSeekResult = Static<typeof DeepSeekResult>;

/** DeepSeek's current pricing period. */
export const PricingTier = oneOf("off-peak", "peak");
export type PricingTier = Static<typeof PricingTier>;

/** A price in USD per million tokens, for each tier. */
export const PriceByTier = obj({ offPeak: num(), peak: num() });
export type PriceByTier = Static<typeof PriceByTier>;

/** One DeepSeek model's published prices. */
export const DeepSeekPrice = obj({
	model: str(),
	cacheHit: PriceByTier,
	cacheMiss: PriceByTier,
	output: PriceByTier,
});
export type DeepSeekPrice = Static<typeof DeepSeekPrice>;

/** DeepSeek's current pricing period, next change and published prices. */
export const DeepSeekPricing = obj({
	period: PricingTier,
	nextChangeAt: EpochMs,
	prices: arr(DeepSeekPrice),
});
export type DeepSeekPricing = Static<typeof DeepSeekPricing>;

/** Everything the quota page shows. */
export const Dashboard = obj({
	connections: obj({ opencodeGo: ConnectionView, deepseek: ConnectionView }),
	opencodeGo: OpenCodeResult,
	deepseek: DeepSeekResult,
	pricing: DeepSeekPricing,
	generatedAt: EpochMs,
});
export type Dashboard = Static<typeof Dashboard>;

/** What `dashboard` takes: whether to bypass the short server cache. */
export const DashboardArgs = obj({ refresh: opt(bool()) });
export type DashboardArgs = Static<typeof DashboardArgs>;

/** A source change from the page: an API key is passed once and never stored in state. */
export const ConnectionChange = obj({
	service: Service,
	mode: SourceMode,
	provider: opt(union([ProviderId, nul()])),
	apiKey: opt(str({ min: 1, max: 4000 })),
});
export type ConnectionChange = Static<typeof ConnectionChange>;

/** The quota page's server object, owner only. */
export const QuotaBoard = roamQuotaPlugin.remote("board", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	methods: {
		dashboard: method(DashboardArgs, Dashboard),
		updateConnection: method(ConnectionChange, ConnectionView),
	},
});
