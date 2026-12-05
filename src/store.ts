import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import type { AgentkitConfig } from "./config.ts";

export function repoRoot(): string {
	return resolve(import.meta.dirname, "..");
}

export function cacheDir(): string {
	return (
		process.env.AGENTKIT_CACHE ?? join(homedir(), ".cache", "agentkit", "repo")
	);
}

export function sourceUrl(config: AgentkitConfig): string {
	const override = process.env.AGENTKIT_SOURCE;
	if (override) return override;
	const source = config.source;
	if (
		source.includes("://") ||
		source.startsWith("/") ||
		source.startsWith(".")
	)
		return source;
	return `https://${source}.git`;
}

export interface CacheUpdate {
	action: "cloned" | "pulled";
	commit: string;
}

export function updateCache(config: AgentkitConfig): CacheUpdate {
	const cache = cacheDir();
	if (!existsSync(join(cache, ".git"))) {
		mkdirSync(dirname(cache), { recursive: true });
		execFileSync("git", ["clone", "--depth", "1", sourceUrl(config), cache], {
			stdio: "pipe",
		});
		return { action: "cloned", commit: headCommit(cache) };
	}
	execFileSync("git", ["-C", cache, "pull", "--ff-only"], { stdio: "pipe" });
	return { action: "pulled", commit: headCommit(cache) };
}

function headCommit(dir: string): string {
	return execFileSync("git", ["-C", dir, "rev-parse", "--short", "HEAD"], {
		encoding: "utf8",
	}).trim();
}
