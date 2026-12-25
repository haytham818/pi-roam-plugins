// Server-side Artideck helpers: finding the adeck command, reading its version and integration status, writing the
// private connection file an installed integration reads, and installing (or reinstalling) the integration folder.

import { constants } from "node:fs";
import { access, mkdir, mkdtemp, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, isAbsolute, join } from "node:path";
import { runProgram } from "@earendil-works/pi-roam/v1/server/shell-env";
import { type ArtideckIntegration, type ArtideckStatus, DEFAULT_LIBRARY_URL, type InstallResult } from "./contract.ts";
import { INTEGRATION_NAME, integrationMain, integrationManifest } from "./integration-template.ts";

/** What the helpers read of the server's runtime. */
export type ArtideckRuntime = {
	/** This device's home folder (a real path). */
	readonly home: string;
	/** This Pi's state directory (a real path). */
	readonly stateDir: string;
	/** Where the server listens, once it does. */
	readonly listening: () => { readonly port: number } | undefined;
};

/** The private connection file an installed integration reads: this Pi's route and its per-run token. */
export function connectionFilePath(runtime: ArtideckRuntime): string {
	return join(runtime.stateDir, "artideck-integration.json");
}

/** Writes the connection file atomically with owner-only permissions. */
async function writeConnection(runtime: ArtideckRuntime, token: string, port: number): Promise<void> {
	const file = connectionFilePath(runtime);
	await mkdir(runtime.stateDir, { recursive: true, mode: 0o700 });
	const temp = `${file}.${process.pid}.tmp`;
	const body = `${JSON.stringify({ url: `http://127.0.0.1:${port}`, token }, null, 2)}\n`;
	await writeFile(temp, body, { mode: 0o600 });
	await rm(file, { force: true }).catch(() => {});
	await rename(temp, file);
}

/** Writes the connection file now when the server listens; false while it does not listen yet. */
export async function ensureConnectionFile(runtime: ArtideckRuntime, token: string): Promise<boolean> {
	const port = runtime.listening()?.port;
	if (port === undefined) return false;
	await writeConnection(runtime, token, port);
	return true;
}

/** Sleeps `ms` milliseconds, ending early when `signal` aborts. */
function pause(ms: number, signal?: AbortSignal): Promise<void> {
	return new Promise((resolve) => {
		if (signal?.aborted === true) {
			resolve();
			return;
		}
		const timer = setTimeout(() => {
			signal?.removeEventListener("abort", onAbort);
			resolve();
		}, ms);
		const onAbort = () => {
			clearTimeout(timer);
			resolve();
		};
		signal?.addEventListener("abort", onAbort, { once: true });
	});
}

/** Waits for this server's listener, then writes the connection file; false when `signal` aborts first. */
export async function publishConnection(
	runtime: ArtideckRuntime,
	token: string,
	signal?: AbortSignal,
): Promise<boolean> {
	while (signal?.aborted !== true) {
		try {
			if (await ensureConnectionFile(runtime, token)) return true;
		} catch {
			// A provider may be listening already but not ready to accept; try again on the next tick.
		}
		await pause(50, signal);
	}
	return false;
}

/** Whether `file` is an executable regular file. */
async function isExecutable(file: string): Promise<boolean> {
	try {
		const info = await stat(file);
		if (!info.isFile()) return false;
		if (process.platform !== "win32") await access(file, constants.X_OK);
		return true;
	} catch {
		return false;
	}
}

/** The `adeck` executable on this machine, if any: this device's `~/.local/bin` first, then `PATH`. */
export async function findAdeck(runtime: ArtideckRuntime): Promise<string | undefined> {
	const names = process.platform === "win32" ? ["adeck.cmd", "adeck.exe", "adeck"] : ["adeck"];
	const dirs = [join(runtime.home, ".local", "bin")];
	for (const part of (process.env.PATH ?? "").split(delimiter)) {
		if (part.length > 0) dirs.push(part);
	}
	for (const dir of dirs) {
		for (const name of names) {
			const file = join(dir, name);
			if (await isExecutable(file)) return file;
		}
	}
	return undefined;
}

/** The result of one adeck command run. */
export type CliRun = {
	readonly code: number | null;
	readonly stdout: string;
	readonly stderr: string;
};

/** Runs the adeck command with the server's environment and this device's home; bounded by time and output size. */
async function runAdeck(
	file: string,
	args: readonly string[],
	runtime: ArtideckRuntime,
	timeoutMs: number,
	signal?: AbortSignal,
): Promise<CliRun> {
	const output = await runProgram(file, args, {
		env: { ...process.env, HOME: runtime.home },
		cwd: runtime.home,
		timeoutMs,
		maxBytes: 256 * 1024,
		...(signal === undefined ? {} : { signal }),
		texts: {
			start: "roam-artideck: Artideck could not be started",
			long: "roam-artideck: Artideck took too long",
			much: "roam-artideck: Artideck printed too much",
			stopped: "roam-artideck: Artideck was stopped",
		},
	});
	return {
		code: output.code,
		stdout: output.stdout.toString("utf8"),
		stderr: output.stderr.toString("utf8"),
	};
}

/** The adeck version line (`adeck 2.3.10` or `ryugi 1.108.1`), empty when it cannot be read. */
async function adeckVersion(file: string, runtime: ArtideckRuntime, signal?: AbortSignal): Promise<string> {
	try {
		const result = await runAdeck(file, ["--version"], runtime, 5_000, signal);
		if (result.code !== 0) return "";
		const line = result.stdout
			.split(/\r?\n/u)
			.map((part) => part.trim())
			.find((part) => part.length > 0);
		return line === undefined ? "" : line.slice(0, 120);
	} catch {
		return "";
	}
}

/** Where Artideck keeps its server home (the hub store): candidates in the CLI's lookup order. */
export function artideckServerHomes(runtime: ArtideckRuntime): string[] {
	const homes: string[] = [];
	const explicit = process.env.RYUGI_SERVER_HOME;
	if (explicit !== undefined && explicit.length > 0) homes.push(explicit);
	const stateEnv = process.env.XDG_STATE_HOME;
	if (stateEnv !== undefined && isAbsolute(stateEnv)) homes.push(join(stateEnv, "artideck", "server"));
	homes.push(join(runtime.home, ".artideck", "server"));
	homes.push(join(runtime.home, ".ryugi", "server"));
	return [...new Set(homes)];
}

/** Whether the Pi Roam integration folder is installed in Artideck, with its path and version. */
export async function integrationStatus(runtime: ArtideckRuntime): Promise<ArtideckIntegration> {
	for (const home of artideckServerHomes(runtime)) {
		const dir = join(home, "integrations", INTEGRATION_NAME);
		try {
			const raw = await readFile(join(dir, "integration.json"), "utf8");
			const manifest = JSON.parse(raw) as { readonly name?: unknown; readonly version?: unknown };
			if (manifest.name !== INTEGRATION_NAME) continue;
			return {
				installed: true,
				path: dir,
				version: typeof manifest.version === "string" ? manifest.version.slice(0, 40) : "",
			};
		} catch {
			// Missing or unreadable here; try the next candidate.
		}
	}
	return { installed: false, path: "", version: "" };
}

/** The integration as Artideck's own `integration list` reports it; undefined when that cannot be read. */
async function integrationFromCli(
	file: string,
	runtime: ArtideckRuntime,
	signal?: AbortSignal,
): Promise<ArtideckIntegration | undefined> {
	try {
		const result = await runAdeck(file, ["integration", "list", "--format", "json"], runtime, 8_000, signal);
		if (result.code !== 0) return undefined;
		const line = result.stdout
			.split(/\r?\n/u)
			.map((part) => part.trim())
			.findLast((part) => part.length > 0);
		if (line === undefined) return undefined;
		const parsed = JSON.parse(line) as { readonly data?: { readonly integrations?: unknown } };
		const list = parsed.data?.integrations;
		if (!Array.isArray(list)) return undefined;
		for (const item of list) {
			if (typeof item !== "object" || item === null) continue;
			const entry = item as { readonly name?: unknown; readonly dir?: unknown; readonly version?: unknown };
			if (entry.name !== INTEGRATION_NAME) continue;
			return {
				installed: true,
				path: typeof entry.dir === "string" ? entry.dir.slice(0, 1000) : "",
				version: typeof entry.version === "string" ? entry.version.slice(0, 40) : "",
			};
		}
		return { installed: false, path: "", version: "" };
	} catch {
		return undefined;
	}
}

/** This machine's Artideck status as the Settings part shows it. */
export async function artideckStatus(runtime: ArtideckRuntime, signal?: AbortSignal): Promise<ArtideckStatus> {
	const file = await findAdeck(runtime);
	const version = file === undefined ? "" : await adeckVersion(file, runtime, signal);
	const integration =
		(file === undefined ? undefined : await integrationFromCli(file, runtime, signal)) ??
		(await integrationStatus(runtime));
	const port = runtime.listening()?.port;
	return {
		cli: { found: file !== undefined, path: file ?? "", version },
		integration,
		piUrl: port === undefined ? "" : `http://127.0.0.1:${port}`,
		libraryUrl: DEFAULT_LIBRARY_URL,
	};
}

/**
 * Installs (or replaces) the Pi Roam integration in Artideck: writes the manifest and the event command, with this
 * Pi's connection file path baked into it, into a fresh folder and hands it to `adeck integration add`.
 */
export async function installIntegration(
	runtime: ArtideckRuntime,
	connectionFile: string,
	signal?: AbortSignal,
): Promise<InstallResult> {
	const file = await findAdeck(runtime);
	if (file === undefined) {
		return {
			kind: "failed",
			error: "Artideck CLI (adeck) was not found. Install Artideck first: npx artideck install --mode artifacts --harness agents --yes",
		};
	}
	const staged = await mkdtemp(join(tmpdir(), "roam-artideck-integration-"));
	try {
		await writeFile(join(staged, "integration.json"), integrationManifest());
		await writeFile(join(staged, "main.mjs"), integrationMain(connectionFile), { mode: 0o755 });
		const result = await runAdeck(file, ["integration", "add", staged], runtime, 20_000, signal);
		if (result.code !== 0) {
			const detail = result.stderr.trim() || result.stdout.trim() || `adeck answered exit ${result.code ?? "null"}`;
			const lines = detail.split(/\r?\n/u).filter((line) => line.length > 0);
			return { kind: "failed", error: lines.slice(-3).join("\n").slice(0, 1600) };
		}
		return { kind: "installed", status: await artideckStatus(runtime, signal) };
	} catch (error) {
		return { kind: "failed", error: error instanceof Error ? error.message : String(error) };
	} finally {
		await rm(staged, { recursive: true, force: true }).catch(() => {});
	}
}
