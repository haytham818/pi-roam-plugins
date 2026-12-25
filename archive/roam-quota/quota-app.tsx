// The quota app's page: the owner's dashboard for OpenCode Go usage and DeepSeek balance and
// pricing. The server resolves keys; the page only ever sees connection metadata and data.

import {
	Button,
	ButtonLink,
	Card,
	Field,
	Form,
	Heading,
	Input,
	Meter,
	Radio,
	SelectionControlAndLabel,
	Skeleton,
	Stack,
	Text,
} from "@earendil-works/elanor-react";
import { type KindName, PI_WORKSPACE, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { ModelProvider, type ProviderId } from "@earendil-works/pi-roam/v1/providers";
import type { AppProps } from "@earendil-works/pi-roam/v1/web";
import {
	ArrowBackIcon,
	ErrorLine,
	homePath,
	RefreshIcon,
	SettingsIcon,
	useAction,
	useHeld,
	useLinkHref,
	useLinks,
	useMe,
	useMessages,
	useThings,
	useWorkspace,
} from "@earendil-works/pi-roam/v1/web";
import { useRoute } from "@earendil-works/pi-roam/v1/web/kit";
import { ProviderMark } from "@earendil-works/pi-roam/v1/web/providers";
import { type ReactNode, useEffect, useMemo, useState } from "react";
import {
	type BalanceRow,
	type ConnectionChange,
	type ConnectionView,
	type Dashboard,
	type DeepSeekResult,
	type OpenCodeResult,
	QuotaBoard,
	SERVICE_PROVIDER_KINDS,
	type Service,
	type SourceMode,
	type UsageMeter,
} from "./contract.ts";
import { messages } from "./messages.ts";
import styles from "./quota-app.module.css";

const SERVICES: readonly Service[] = ["opencode-go", "deepseek"];
const SERVICE_LABEL: Readonly<Record<Service, string>> = {
	"opencode-go": "OpenCode Go",
	deepseek: "DeepSeek",
};
const INFO = ["info"] as const;
const NO_READ = [] as const;

/** One matching Roam provider offered in the source picker. */
export type ProviderChoice = { readonly provider: ProviderId; readonly name: string };
export type ProvidersStatus = "loading" | "ready" | "error";
export type QuotaSaveState = { readonly ok: true } | { readonly ok: false; readonly error: string };

export type QuotaScreenProps = {
	readonly report: Dashboard | undefined;
	readonly providers: Readonly<Record<Service, readonly ProviderChoice[]>>;
	readonly providersStatus: ProvidersStatus;
	readonly refreshing: boolean;
	readonly loadError: string | undefined;
	readonly onRefresh: () => void;
	readonly onSave: (change: ConnectionChange) => Promise<QuotaSaveState>;
};

function formatDuration(ms: number): string {
	const totalMinutes = Math.max(0, Math.round(ms / 60_000));
	if (totalMinutes < 1) return "<1m";
	const days = Math.floor(totalMinutes / 1440);
	const hours = Math.floor((totalMinutes % 1440) / 60);
	const minutes = totalMinutes % 60;
	if (days > 0) return hours > 0 ? `${days}d ${hours}h` : `${days}d`;
	if (hours > 0) return minutes > 0 ? `${hours}h ${minutes}m` : `${hours}h`;
	return `${minutes}m`;
}

function formatMoney(currency: string, amount: string): string {
	const code = currency.toUpperCase();
	const value = Number(amount);
	if (amount.trim().length > 0 && Number.isFinite(value)) {
		try {
			return new Intl.NumberFormat(undefined, {
				style: "currency",
				currency: code,
				minimumFractionDigits: 2,
			}).format(value);
		} catch {
			// Unknown currency code: show the code and the amount below.
		}
	}
	return `${code} ${amount}`;
}

function formatUsd(value: number): string {
	return new Intl.NumberFormat("en-US", {
		style: "currency",
		currency: "USD",
		minimumFractionDigits: 2,
		maximumFractionDigits: 4,
	}).format(value);
}

function SourceLabel({ connection }: { readonly connection: ConnectionView }) {
	const { t } = useMessages(messages);
	const text =
		connection.mode === "manual"
			? connection.manualKey
				? t("sourceManualSaved")
				: t("sourceManualInfo")
			: connection.mode === "auto"
				? connection.providerName.length > 0
					? t("sourceAutoResolved", connection.providerName)
					: t("sourceAutoInfo")
				: t("sourceProviderInfo", connection.providerName);
	return (
		<Text className={styles.source} data-quota-source-info={connection.mode}>
			{text}
		</Text>
	);
}

function Problem({
	result,
	service,
}: {
	readonly result: Exclude<OpenCodeResult | DeepSeekResult, { readonly kind: "ok" }>;
	readonly service: Service;
}) {
	const { t } = useMessages(messages);
	let text: string;
	switch (result.code) {
		case "no-provider":
			text = t("errNoProvider", SERVICE_LABEL[service]);
			break;
		case "provider-sign-in":
			text = t("errProviderSignIn", SERVICE_LABEL[service]);
			break;
		case "provider-key":
			text = t("errProviderKey");
			break;
		case "vault":
			text = t("errVault");
			break;
		case "no-key":
			text = t("errNoKey");
			break;
		case "auth":
			text = t("errAuth");
			break;
		case "rate-limit":
			text = t("errRateLimit");
			break;
		case "http":
			text = t("errHttp");
			break;
		case "network":
			text = t("errNetwork");
			break;
		case "bad-response":
			text = t("errBadResponse");
			break;
		default:
			text = t("errUnexpected");
	}
	return (
		<div className={styles.problem} data-kind={result.kind} data-quota-problem={result.code}>
			<Text className={styles.problemText}>{text}</Text>
		</div>
	);
}

function UsageRow({
	id,
	label,
	meter,
	now,
}: {
	readonly id: "rolling" | "weekly" | "monthly";
	readonly label: string;
	readonly meter: UsageMeter;
	readonly now: number;
}) {
	const { t } = useMessages(messages);
	const percent = Number.isFinite(meter.percent) ? meter.percent : 0;
	const clamped = Math.max(0, Math.min(100, percent));
	const rounded = Math.round(percent);
	const statusText =
		meter.status === "ok" ? t("statusOk") : meter.status === "rate-limited" ? t("statusRateLimited") : meter.status;
	const semantic = meter.status !== "ok" || percent >= 100 ? "negative" : percent >= 80 ? "warning" : "neutral";
	const resetText = meter.resetsAt === null ? t("noReset") : t("resetsIn", formatDuration(meter.resetsAt - now));
	const resetTitle = meter.resetsAt === null ? undefined : new Date(meter.resetsAt).toLocaleString();
	return (
		<div className={styles.usageRow} data-quota-meter={id}>
			<div className={styles.usageHead}>
				<Text className={styles.usageLabel}>{label}</Text>
				<div className={styles.usageNumbers}>
					<span className={styles.usageValue} data-quota-percent={rounded}>
						{rounded}%
					</span>
					<span className={styles.status} data-status={meter.status}>
						{statusText}
					</span>
				</div>
			</div>
			<Meter.Root
				aria-label={`${label}: ${t("used", `${rounded}%`)}`}
				className={styles.meter}
				max={100}
				semantic={semantic}
				value={clamped}
			>
				<Meter.Track className={styles.meterTrack}>
					<Meter.Indicator />
				</Meter.Track>
			</Meter.Root>
			<Text className={styles.reset} title={resetTitle}>
				{resetText}
			</Text>
		</div>
	);
}

function Balance({ row }: { readonly row: BalanceRow }) {
	const { t } = useMessages(messages);
	return (
		<div className={styles.balanceRow} data-quota-balance={row.currency}>
			<div className={styles.balanceMain}>
				<Text className={styles.balanceLabel}>
					{t("totalBalance")} · {row.currency}
				</Text>
				<div className={styles.balanceValue}>{formatMoney(row.currency, row.total)}</div>
			</div>
			<div className={styles.balanceMeta}>
				<div className={styles.balanceMetaRow}>
					<span>{t("granted")}</span>
					<span className={styles.num}>{formatMoney(row.currency, row.granted)}</span>
				</div>
				<div className={styles.balanceMetaRow}>
					<span>{t("toppedUp")}</span>
					<span className={styles.num}>{formatMoney(row.currency, row.toppedUp)}</span>
				</div>
			</div>
		</div>
	);
}

function ConnectionEditor({
	service,
	connection,
	providers,
	providersStatus,
	onSave,
	onClose,
}: {
	readonly service: Service;
	readonly connection: ConnectionView;
	readonly providers: readonly ProviderChoice[];
	readonly providersStatus: ProvidersStatus;
	readonly onSave: (change: ConnectionChange) => Promise<QuotaSaveState>;
	readonly onClose: () => void;
}) {
	const { t } = useMessages(messages);
	const initial =
		connection.mode === "manual"
			? "manual"
			: connection.mode === "provider" && connection.provider !== null
				? `provider:${connection.provider}`
				: "auto";
	const [choice, setChoice] = useState(initial);
	const [apiKey, setApiKey] = useState("");
	const [show, setShow] = useState(false);
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState<string | undefined>(undefined);
	const manual = choice === "manual";

	const options = providers.map((provider) => ({
		value: `provider:${provider.provider}`,
		label: t("sourceProvider", provider.name),
	}));
	if (
		connection.mode === "provider" &&
		connection.provider !== null &&
		!providers.some((provider) => provider.provider === connection.provider)
	) {
		options.push({
			value: `provider:${connection.provider}`,
			label: t(
				"sourceProvider",
				connection.providerName.length > 0 ? connection.providerName : t("sourceProviderUnknown"),
			),
		});
	}

	const submit = async () => {
		if (saving) return;
		const mode: SourceMode = choice === "manual" ? "manual" : choice.startsWith("provider:") ? "provider" : "auto";
		const key = apiKey.trim();
		if (mode === "manual" && !connection.manualKey && key.length === 0) {
			setError(t("enterKey"));
			return;
		}
		const change: ConnectionChange = { service, mode };
		if (mode === "provider") {
			const provider = choice.slice("provider:".length) as ProviderId;
			if (provider.length === 0) {
				setError(t("chooseProvider"));
				return;
			}
			change.provider = provider;
		}
		if (mode === "manual" && key.length > 0) change.apiKey = key;
		setSaving(true);
		setError(undefined);
		const result = await onSave(change);
		setSaving(false);
		if (result.ok) {
			setApiKey("");
			setShow(false);
			onClose();
		} else {
			setError(result.error);
		}
	};

	return (
		<Form
			onFormSubmit={() => {
				void submit();
			}}
		>
			<div className={styles.editor} data-quota-editor={service}>
				<Field.Root>
					<Field.Label>{t("source")}</Field.Label>
					<Radio.Group
						aria-label={t("source")}
						disabled={saving}
						onValueChange={(next: string) => {
							setChoice(next);
							setError(undefined);
						}}
						value={choice}
					>
						<Stack gap="xxSmall">
							<SelectionControlAndLabel
								control={
									<Radio.Root data-quota-source="auto" value="auto">
										<Radio.Indicator />
									</Radio.Root>
								}
							>
								{t("sourceAuto")}
							</SelectionControlAndLabel>
							{providers.map((provider) => (
								<SelectionControlAndLabel
									control={
										<Radio.Root data-quota-source="provider" value={`provider:${provider.provider}`}>
											<Radio.Indicator />
										</Radio.Root>
									}
									key={provider.provider}
								>
									{t("sourceProvider", provider.name)}
								</SelectionControlAndLabel>
							))}
							{options
								.filter(
									(option) => !providers.some((provider) => `provider:${provider.provider}` === option.value),
								)
								.map((option) => (
									<SelectionControlAndLabel
										control={
											<Radio.Root data-quota-source="provider" key={option.value} value={option.value}>
												<Radio.Indicator />
											</Radio.Root>
										}
										key={option.value}
									>
										{option.label}
									</SelectionControlAndLabel>
								))}
							<SelectionControlAndLabel
								control={
									<Radio.Root data-quota-source="manual" value="manual">
										<Radio.Indicator />
									</Radio.Root>
								}
							>
								{t("sourceManual")}
							</SelectionControlAndLabel>
						</Stack>
					</Radio.Group>
					{providersStatus === "loading" ? (
						<Field.Description>{t("checkingProviders")}</Field.Description>
					) : providersStatus === "error" ? (
						<Field.Description>{t("noProviderList")}</Field.Description>
					) : providers.length === 0 ? (
						<Field.Description>{t("noProvider", SERVICE_LABEL[service])}</Field.Description>
					) : null}
				</Field.Root>
				{manual ? (
					<Field.Root>
						<Field.Label>{t("apiKey")}</Field.Label>
						<Stack align="center" direction="row" gap="small">
							<Input
								aria-label={t("apiKey")}
								autoComplete="new-password"
								data-quota-api-key=""
								disabled={saving}
								onValueChange={(next: string) => {
									setApiKey(next);
									setError(undefined);
								}}
								placeholder={connection.manualKey ? t("apiKeyReplacePlaceholder") : t("apiKeyPlaceholder")}
								spellCheck={false}
								type={show ? "text" : "password"}
								value={apiKey}
							/>
							<Button
								data-quota-show-key={show ? "shown" : "hidden"}
								disabled={saving}
								hierarchy="tertiary"
								onClick={() => setShow((now) => !now)}
								type="button"
							>
								{show ? t("hide") : t("show")}
							</Button>
						</Stack>
						<Field.Description>{connection.manualKey ? t("apiKeySaved") : t("apiKeyHint")}</Field.Description>
					</Field.Root>
				) : null}
				{error !== undefined ? <ErrorLine text={error} /> : null}
				<Stack align="center" direction="row" gap="small">
					<Button data-quota-save="" disabled={saving} pending={saving} type="submit">
						{t(saving ? "saving" : "save")}
					</Button>
					<Button disabled={saving} hierarchy="tertiary" onClick={onClose} type="button">
						{t("cancel")}
					</Button>
				</Stack>
			</div>
		</Form>
	);
}

function OpenCodeCard({
	connection,
	result,
	editing,
	providers,
	providersStatus,
	now,
	onEdit,
	onClose,
	onSave,
}: {
	readonly connection: ConnectionView;
	readonly result: OpenCodeResult;
	readonly editing: boolean;
	readonly providers: readonly ProviderChoice[];
	readonly providersStatus: ProvidersStatus;
	readonly now: number;
	readonly onEdit: () => void;
	readonly onClose: () => void;
	readonly onSave: (change: ConnectionChange) => Promise<QuotaSaveState>;
}) {
	const { t } = useMessages(messages);
	return (
		<Card className={styles.card} data-quota-service="opencode-go">
			<div className={styles.cardBody}>
				<div className={styles.cardHeader}>
					<div className={styles.identity}>
						<div aria-hidden="true" className={styles.mark} data-service="opencode-go">
							<ProviderMark kind={SERVICE_PROVIDER_KINDS["opencode-go"] as KindName} size="1.5rem" />
						</div>
						<div className={styles.identityText}>
							<Heading level={2} size={4}>
								{t("openCodeTitle")}
							</Heading>
							<SourceLabel connection={connection} />
						</div>
					</div>
					{editing ? null : (
						<Button
							data-quota-edit="opencode-go"
							density="compact"
							hierarchy="tertiary"
							iconStart={<SettingsIcon />}
							onClick={onEdit}
						>
							{t("configure")}
						</Button>
					)}
				</div>
				{editing ? (
					<ConnectionEditor
						connection={connection}
						onClose={onClose}
						onSave={onSave}
						providers={providers}
						providersStatus={providersStatus}
						service="opencode-go"
					/>
				) : null}
				{result.kind === "ok" ? (
					<div className={styles.usageList}>
						<UsageRow id="rolling" label={t("rolling")} meter={result.usage.rolling} now={now} />
						<UsageRow id="weekly" label={t("weekly")} meter={result.usage.weekly} now={now} />
						<UsageRow id="monthly" label={t("monthly")} meter={result.usage.monthly} now={now} />
					</div>
				) : (
					<Problem result={result} service="opencode-go" />
				)}
			</div>
		</Card>
	);
}

function DeepSeekCard({
	connection,
	result,
	pricing,
	editing,
	providers,
	providersStatus,
	now,
	onEdit,
	onClose,
	onSave,
}: {
	readonly connection: ConnectionView;
	readonly result: DeepSeekResult;
	readonly pricing: Dashboard["pricing"];
	readonly editing: boolean;
	readonly providers: readonly ProviderChoice[];
	readonly providersStatus: ProvidersStatus;
	readonly now: number;
	readonly onEdit: () => void;
	readonly onClose: () => void;
	readonly onSave: (change: ConnectionChange) => Promise<QuotaSaveState>;
}) {
	const { t } = useMessages(messages);
	const period = pricing.period;
	const nextText =
		period === "peak"
			? t("offPeakStartsIn", formatDuration(pricing.nextChangeAt - now))
			: t("peakStartsIn", formatDuration(pricing.nextChangeAt - now));
	return (
		<Card className={styles.card} data-quota-service="deepseek">
			<div className={styles.cardBody}>
				<div className={styles.cardHeader}>
					<div className={styles.identity}>
						<div aria-hidden="true" className={styles.mark} data-service="deepseek">
							<ProviderMark kind={SERVICE_PROVIDER_KINDS.deepseek as KindName} size="1.5rem" />
						</div>
						<div className={styles.identityText}>
							<Heading level={2} size={4}>
								{t("deepSeekTitle")}
							</Heading>
							<SourceLabel connection={connection} />
						</div>
					</div>
					{editing ? null : (
						<Button
							data-quota-edit="deepseek"
							density="compact"
							hierarchy="tertiary"
							iconStart={<SettingsIcon />}
							onClick={onEdit}
						>
							{t("configure")}
						</Button>
					)}
				</div>
				{editing ? (
					<ConnectionEditor
						connection={connection}
						onClose={onClose}
						onSave={onSave}
						providers={providers}
						providersStatus={providersStatus}
						service="deepseek"
					/>
				) : null}
				{result.kind === "ok" ? (
					<div className={styles.balanceBlock}>
						{result.balance.balances.length === 0 ? (
							<Text className={styles.muted}>{t("noBalances")}</Text>
						) : (
							result.balance.balances.map((row) => <Balance key={row.currency} row={row} />)
						)}
						<div
							className={styles.availability}
							data-quota-available={result.balance.isAvailable ? "true" : "false"}
						>
							<span aria-hidden="true" className={styles.availabilityDot} />
							<Text className={styles.availabilityText}>
								{result.balance.isAvailable ? t("available") : t("insufficient")}
							</Text>
						</div>
					</div>
				) : (
					<Problem result={result} service="deepseek" />
				)}
				<section className={styles.pricing} data-quota-pricing-period={period}>
					<div className={styles.pricingHead}>
						<Heading level={3} size={5}>
							{t("pricingPeriod")}
						</Heading>
						<span className={styles.pricingBadge} data-period={period}>
							{period === "peak" ? t("peak") : t("offPeak")}
						</span>
					</div>
					<Text className={styles.pricingNote}>{period === "peak" ? t("peakNote") : t("offPeakNote")}</Text>
					<Text className={styles.reset} title={new Date(pricing.nextChangeAt).toLocaleString()}>
						{nextText}
					</Text>
					<div className={styles.priceTableWrap}>
						<table className={styles.priceTable}>
							<caption className={styles.caption}>{t("pricesCaption")}</caption>
							<thead>
								<tr>
									<th scope="col">{t("model")}</th>
									<th scope="col">{t("cacheHit")}</th>
									<th scope="col">{t("cacheMiss")}</th>
									<th scope="col">{t("output")}</th>
								</tr>
							</thead>
							<tbody>
								{pricing.prices.map((price) => (
									<tr key={price.model}>
										<th scope="row">{price.model}</th>
										<td>{formatUsd(period === "peak" ? price.cacheHit.peak : price.cacheHit.offPeak)}</td>
										<td>{formatUsd(period === "peak" ? price.cacheMiss.peak : price.cacheMiss.offPeak)}</td>
										<td>{formatUsd(period === "peak" ? price.output.peak : price.output.offPeak)}</td>
									</tr>
								))}
							</tbody>
						</table>
					</div>
					<Text className={styles.schedule}>{t("pricingSchedule")}</Text>
				</section>
			</div>
		</Card>
	);
}

/** The app's top-left back control: back to Coding on the current target, or Home at home. */
function QuotaBackButton() {
	const { t } = useMessages(messages);
	const route = useRoute();
	const links = useLinks();
	const href = useLinkHref();
	if (route.kind === "target" || route.kind === "at") {
		return (
			<Button
				data-quota-back=""
				density="compact"
				hierarchy="tertiary"
				iconStart={<ArrowBackIcon />}
				onClick={() => links.open(route.target, { kind: "app", app: CodingApp })}
				type="button"
			>
				{t("back")}
			</Button>
		);
	}
	return (
		<ButtonLink
			data-quota-back=""
			density="compact"
			hierarchy="tertiary"
			href={href(homePath([]))}
			iconStart={<ArrowBackIcon />}
		>
			{t("back")}
		</ButtonLink>
	);
}

/** The app page: the top-left back control and the centered content column. */
function QuotaPage({ children, away }: { readonly children: ReactNode; readonly away?: string }) {
	return (
		<main className={styles.page} data-quota-app="" data-quota-away={away}>
			<div className={styles.backBar}>
				<QuotaBackButton />
			</div>
			<div className={styles.app} data-selectable="">
				{children}
			</div>
		</main>
	);
}

/** A card header's shapes while the dashboard loads. */
function LoadingHeader() {
	return (
		<div className={styles.cardHeader}>
			<div className={styles.identity}>
				<Skeleton className={styles.skMark} />
				<div className={styles.identityText}>
					<Skeleton className={styles.skTitle} />
					<Skeleton className={styles.skSource} />
				</div>
			</div>
			<Skeleton className={styles.skAction} />
		</div>
	);
}

/** The dashboard's loading view: animated skeleton cards and a spinning status mark. */
function QuotaLoading({ error, onRetry }: { readonly error: string | undefined; readonly onRetry: () => void }) {
	const { t } = useMessages(messages);
	if (error !== undefined) {
		return (
			<div className={styles.empty} data-quota-loading="error">
				<ErrorLine text={error} />
				<Button onClick={onRetry}>{t("retry")}</Button>
			</div>
		);
	}
	return (
		<div className={styles.loading} data-quota-loading="">
			<header className={styles.header}>
				<div className={styles.headingGroup}>
					<Heading level={1} size={2}>
						{t("pageTitle")}
					</Heading>
					<Text className={styles.subtitle}>{t("subtitle")}</Text>
				</div>
				<output className={styles.loadingPill} aria-live="polite">
					<span aria-hidden="true" className={styles.loadingSpinner} data-quota-spinner="">
						<RefreshIcon />
					</span>
					<Text className={styles.updated}>{t("loading")}</Text>
				</output>
			</header>
			<div aria-hidden="true" className={styles.grid}>
				<Card className={styles.card}>
					<div className={styles.cardBody}>
						<LoadingHeader />
						<div className={styles.skeletonRows}>
							{["rolling", "weekly", "monthly"].map((id) => (
								<div className={styles.skeletonRow} key={id}>
									<div className={styles.skeletonRowHead}>
										<Skeleton className={styles.skLabel} />
										<Skeleton className={styles.skPercent} />
									</div>
									<Skeleton className={styles.skMeter} />
									<Skeleton className={styles.skReset} />
								</div>
							))}
						</div>
					</div>
				</Card>
				<Card className={styles.card}>
					<div className={styles.cardBody}>
						<LoadingHeader />
						<div className={styles.skeletonBalance}>
							<Skeleton className={styles.skCaption} />
							<Skeleton className={styles.skBalance} />
							<div className={styles.skeletonMetaRow}>
								<Skeleton className={styles.skMeta} />
								<Skeleton className={styles.skMetaShort} />
							</div>
							<Skeleton className={styles.skReset} />
						</div>
						<div className={styles.skeletonPricing}>
							<div className={styles.skeletonRowHead}>
								<Skeleton className={styles.skSection} />
								<Skeleton className={styles.skBadge} />
							</div>
							<Skeleton className={styles.skNote} />
							<Skeleton className={styles.skTable} />
							<Skeleton className={styles.skTable} />
							<Skeleton className={styles.skSchedule} />
						</div>
					</div>
				</Card>
			</div>
		</div>
	);
}

/** The presentational quota dashboard, also used directly by page tests. */
export function QuotaScreen({
	report,
	providers,
	providersStatus,
	refreshing,
	loadError,
	onRefresh,
	onSave,
}: QuotaScreenProps) {
	const { t } = useMessages(messages);
	const [editing, setEditing] = useState<Service | null>(null);
	if (report === undefined) {
		return (
			<QuotaPage>
				<QuotaLoading error={loadError} onRetry={onRefresh} />
			</QuotaPage>
		);
	}
	const now = Date.now();
	const updated = new Intl.DateTimeFormat(undefined, {
		hour: "2-digit",
		minute: "2-digit",
	}).format(new Date(report.generatedAt));
	return (
		<QuotaPage>
			<header className={styles.header}>
				<div className={styles.headingGroup}>
					<Heading level={1} size={2}>
						{t("pageTitle")}
					</Heading>
					<Text className={styles.subtitle}>{t("subtitle")}</Text>
				</div>
				<Stack align="center" direction="row" gap="small" wrap="wrap" className={styles.actions}>
					<Text className={styles.updated}>{t("updated", updated)}</Text>
					<Button
						className={styles.refreshButton}
						data-quota-refresh=""
						hierarchy="secondary"
						iconStart={<RefreshIcon />}
						onClick={onRefresh}
						pending={refreshing}
					>
						{t(refreshing ? "refreshing" : "refresh")}
					</Button>
				</Stack>
			</header>
			{loadError !== undefined ? (
				<div className={styles.loadError} data-quota-load-error="">
					<ErrorLine text={loadError} />
				</div>
			) : null}
			<div className={styles.grid}>
				<OpenCodeCard
					connection={report.connections.opencodeGo}
					editing={editing === "opencode-go"}
					now={now}
					onClose={() => setEditing(null)}
					onEdit={() => setEditing("opencode-go")}
					onSave={onSave}
					providers={providers["opencode-go"]}
					providersStatus={providersStatus}
					result={report.opencodeGo}
				/>
				<DeepSeekCard
					connection={report.connections.deepseek}
					editing={editing === "deepseek"}
					now={now}
					onClose={() => setEditing(null)}
					onEdit={() => setEditing("deepseek")}
					onSave={onSave}
					pricing={report.pricing}
					providers={providers.deepseek}
					providersStatus={providersStatus}
					result={report.deepseek}
				/>
			</div>
		</QuotaPage>
	);
}

/** The quota app: owner check and Pi's Global id, then the data-connected screen. */
export function QuotaAppView(_props: AppProps) {
	const { t } = useMessages(messages);
	const me = useMe();
	if (me === undefined) return null;
	if (me.kind !== "person" || !me.owner) {
		return (
			<QuotaPage away="not-owner">
				<div className={styles.empty}>
					<Text className={styles.subtitle}>{t("onlyOwners")}</Text>
				</div>
			</QuotaPage>
		);
	}
	return <OwnerView />;
}

function OwnerView() {
	const { t } = useMessages(messages);
	const global = useWorkspace(PI_WORKSPACE, INFO);
	if (global.kind === "loading") return null;
	if (global.kind === "failed") {
		return (
			<QuotaPage>
				<div className={styles.empty}>
					<ErrorLine text={global.error} />
				</div>
			</QuotaPage>
		);
	}
	if (global.kind === "unavailable") {
		return (
			<QuotaPage>
				<div className={styles.empty}>
					<Text className={styles.subtitle}>{global.why ?? t("notAvailable")}</Text>
				</div>
			</QuotaPage>
		);
	}
	return <Connected pi={global.held.data.info.workspace} />;
}

function Connected({ pi }: { readonly pi: WorkspaceId }) {
	const { t } = useMessages(messages);
	const board = useHeld(QuotaBoard, {}, NO_READ);
	const listed = useThings(pi, { kind: ModelProvider, from: "here" });
	const boardRef = board.kind === "ready" ? board.held.plain : undefined;
	const load = useAction(boardRef);
	const refresh = useAction(boardRef);
	const save = useAction(boardRef);
	const [report, setReport] = useState<Dashboard | undefined>(undefined);
	const [loadError, setLoadError] = useState<string | undefined>(undefined);

	const providers = useMemo((): Record<Service, ProviderChoice[]> => {
		const choices: Record<Service, ProviderChoice[]> = { "opencode-go": [], deepseek: [] };
		if (listed.kind !== "ready") return choices;
		for (const row of listed.rows) {
			if (!row.available || row.hidden || row.blocked !== null) continue;
			for (const service of SERVICES) {
				if (row.kind === SERVICE_PROVIDER_KINDS[service]) {
					choices[service].push({ provider: row.thing as ProviderId, name: row.name });
				}
			}
		}
		return choices;
	}, [listed]);
	const providersStatus: ProvidersStatus =
		listed.kind === "ready" ? "ready" : listed.kind === "loading" ? "loading" : "error";

	useEffect(() => {
		if (boardRef === undefined) return;
		let cancelled = false;
		const loadNow = async (force: boolean) => {
			const result = await load.run((ctx) => boardRef.dashboard({ refresh: force }, ctx));
			if (cancelled) return;
			if (result.kind === "done") {
				setReport(result.value);
				setLoadError(undefined);
			} else if (result.kind === "failed") {
				setLoadError(result.error);
			}
		};
		void loadNow(false);
		const timer = setInterval(() => {
			void loadNow(false);
		}, 30_000);
		return () => {
			cancelled = true;
			clearInterval(timer);
		};
		// `load.run` stays one function for the visit: depending on `load` itself would rerun on every pending flip and loop.
	}, [boardRef, load.run]);

	const onRefresh = () => {
		if (boardRef === undefined) return;
		void refresh
			.run((ctx) => boardRef.dashboard({ refresh: true }, ctx))
			.then((result) => {
				if (result.kind === "done") {
					setReport(result.value);
					setLoadError(undefined);
				} else if (result.kind === "failed") {
					setLoadError(result.error);
				}
			});
	};

	const onSave = async (change: ConnectionChange): Promise<QuotaSaveState> => {
		if (boardRef === undefined) return { ok: false, error: t("saveFailed") };
		const result = await save.run(async (ctx) => {
			await boardRef.updateConnection(change, ctx);
			return await boardRef.dashboard({ refresh: true }, ctx);
		});
		if (result.kind === "done") {
			setReport(result.value);
			setLoadError(undefined);
			return { ok: true };
		}
		if (result.kind === "failed") return { ok: false, error: result.error };
		return { ok: false, error: t("busy") };
	};

	if (board.kind === "loading") {
		return (
			<QuotaPage>
				<QuotaLoading error={undefined} onRetry={onRefresh} />
			</QuotaPage>
		);
	}
	if (board.kind === "failed") {
		return (
			<QuotaPage>
				<div className={styles.empty}>
					<ErrorLine text={board.error} />
				</div>
			</QuotaPage>
		);
	}
	if (board.kind === "unavailable") {
		return (
			<QuotaPage>
				<div className={styles.empty}>
					<Text>{board.why ?? t("notAvailable")}</Text>
				</div>
			</QuotaPage>
		);
	}
	return (
		<QuotaScreen
			loadError={loadError}
			onRefresh={onRefresh}
			onSave={onSave}
			providers={providers}
			providersStatus={providersStatus}
			refreshing={refresh.pending}
			report={report}
		/>
	);
}
