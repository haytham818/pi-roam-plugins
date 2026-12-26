// Runs a command with a suitable Node.js (>= 26.15.1) first on PATH.
// Usage: node scripts/with-node.mjs <command> [args...]
// Node lookup order: PI_ROAM_NODE / NODE env vars -> node on PATH -> Node shipped in the Pi Roam install dir.
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { delimiter, dirname, join, sep } from "node:path";

const MINIMUM = [26, 15, 1];
const MINIMUM_TEXT = MINIMUM.join(".");
const NODE_NAME = process.platform === "win32" ? "node.exe" : "node";

function parseVersion(text) {
	const match = /v?(\d+)\.(\d+)\.(\d+)/.exec(text);
	return match ? [Number(match[1]), Number(match[2]), Number(match[3])] : undefined;
}

function isNewEnough(version) {
	for (let i = 0; i < MINIMUM.length; i++) {
		if (version[i] !== MINIMUM[i]) return version[i] > MINIMUM[i];
	}
	return true;
}

function compareVersions(a, b) {
	for (let i = 0; i < 3; i++) {
		if (a[i] !== b[i]) return a[i] - b[i];
	}
	return 0;
}

function nodeVersion(path) {
	if (!path || !existsSync(path)) return undefined;
	try {
		if (!statSync(path).isFile()) return undefined;
	} catch {
		return undefined;
	}
	const result = spawnSync(path, ["--version"], { encoding: "utf8", timeout: 10000 });
	if (result.status !== 0 || typeof result.stdout !== "string") return undefined;
	return parseVersion(result.stdout.trim());
}

function findOnPath(name) {
	for (const dir of (process.env.PATH ?? "").split(delimiter)) {
		if (!dir) continue;
		const candidate = join(dir, name);
		if (existsSync(candidate)) return candidate;
	}
	return undefined;
}

function resolveNodeFromEnv(variable, strict) {
	const value = process.env[variable];
	if (!value) return undefined;
	const path = value.includes(sep) || value.includes("/") || value.includes("\\") ? value : findOnPath(value);
	const version = nodeVersion(path);
	if (!version || !isNewEnough(version)) {
		// npm sets NODE to the node running npm; a too-old value is not an explicit user choice, so fall through.
		if (!strict) return undefined;
		const found = version ? `Node ${version.join(".")}` : `no Node executable (${path ?? value})`;
		throw new Error(`${variable} must point to Node >= ${MINIMUM_TEXT}; got ${found}`);
	}
	return { path, version, source: variable };
}

function piDataDir() {
	const home = homedir();
	if (process.platform === "darwin") return join(home, "Library", "Application Support", "Pi");
	if (process.platform === "win32") {
		const local = process.env.LOCALAPPDATA || join(home, "AppData", "Local");
		return join(local, "Pi");
	}
	const xdg = process.env.XDG_DATA_HOME;
	const base = xdg?.startsWith("/") ? xdg : join(home, ".local", "share");
	return join(base, "pi");
}

function directoryEntries(dir) {
	try {
		return readdirSync(dir, { withFileTypes: true }).map((entry) => join(dir, entry.name));
	} catch {
		return [];
	}
}

function findInPiInstall() {
	const install = join(piDataDir(), "install");
	const candidates = [
		// Pi's shared Node builds: install/node/<node-vX.Y.Z-...>/bin/node
		...directoryEntries(join(install, "node")).map((dir) => join(dir, "bin", NODE_NAME)),
		// Pi Roam build's own Node: install/pi-roam/<version>/node/bin/node
		...directoryEntries(join(install, "pi-roam")).map((dir) => join(dir, "node", "bin", NODE_NAME)),
		join(install, "pi-roam", "current", "node", "bin", NODE_NAME),
	];
	const found = [];
	for (const path of candidates) {
		const version = nodeVersion(path);
		if (version && isNewEnough(version)) found.push({ path, version, source: "Pi Roam install" });
	}
	// Prefer directories whose name carries the version, but the binary's version decides.
	found.sort((a, b) => compareVersions(b.version, a.version) || a.path.localeCompare(b.path));
	return found[0];
}

function findNode() {
	for (const [variable, strict] of [
		["PI_ROAM_NODE", true],
		["NODE", false],
	]) {
		const fromEnv = resolveNodeFromEnv(variable, strict);
		if (fromEnv) return fromEnv;
	}

	const pathNode = findOnPath(NODE_NAME);
	if (pathNode) {
		const version = nodeVersion(pathNode);
		if (version && isNewEnough(version)) return { path: pathNode, version, source: "PATH" };
	}

	const fromPi = findInPiInstall();
	if (fromPi) return fromPi;

	const pathVersion = pathNode ? nodeVersion(pathNode) : undefined;
	const details = [
		pathNode
			? `node on PATH is ${pathNode}${pathVersion ? ` (v${pathVersion.join(".")})` : ""}`
			: "no node found on PATH",
		`looked for Pi Roam's Node under ${join(piDataDir(), "install")}`,
	].join("; ");
	throw new Error(
		`Node.js >= ${MINIMUM_TEXT} is required (Pi Roam needs its --managed-zone-memory flag), but none was found (${details}).\n` +
			`Set PI_ROAM_NODE=/path/to/node (>= ${MINIMUM_TEXT}) or put such a node first on PATH.`,
	);
}

function main() {
	const args = process.argv.slice(2);
	if (args.length === 0) {
		console.error("usage: node scripts/with-node.mjs <command> [args...]");
		process.exit(2);
	}
	const node = findNode();
	const binDir = dirname(node.path);
	const env = { ...process.env };
	const pathValue = env.PATH ?? env.Path ?? "";
	const parts = pathValue.split(delimiter).filter((part) => part && part !== binDir);
	env.PATH = [binDir, ...parts].join(delimiter);
	if (process.platform === "win32" && env.Path !== undefined) env.Path = env.PATH;
	env.NODE = node.path;

	const [command, ...commandArgs] = args;
	const result = spawnSync(command === "node" ? node.path : command, commandArgs, {
		env,
		stdio: "inherit",
		shell: process.platform === "win32",
	});
	if (result.error) {
		console.error(`with-node: failed to run ${command}: ${result.error.message}`);
		process.exit(1);
	}
	if (result.signal) {
		process.kill(process.pid, result.signal);
	}
	process.exit(result.status ?? 1);
}

try {
	main();
} catch (error) {
	console.error(`with-node: ${error instanceof Error ? error.message : String(error)}`);
	process.exit(1);
}
