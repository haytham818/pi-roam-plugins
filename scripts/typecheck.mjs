// Runs `tsc -p <dir>` for every workspace package under packages/ that has a tsconfig.json.
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";

const PACKAGES = "packages";

const dirs = existsSync(PACKAGES)
	? readdirSync(PACKAGES, { withFileTypes: true })
			.filter((entry) => entry.isDirectory())
			.map((entry) => join(PACKAGES, entry.name))
			.filter((dir) => existsSync(join(dir, "tsconfig.json")))
			.sort()
	: [];

let failed = false;
for (const dir of dirs) {
	console.log(`\n> tsc -p ${dir}`);
	const result = spawnSync("tsc", ["-p", dir], { stdio: "inherit", shell: process.platform === "win32" });
	if (result.status !== 0) failed = true;
}

if (failed) process.exit(1);
