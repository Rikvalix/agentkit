import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { AgentkitConfig } from "./config.ts";

export interface ScaffoldResult {
	created: string[];
	skipped: string[];
}

export function applyScaffold(
	projectDir: string,
	store: string,
	config: AgentkitConfig,
): ScaffoldResult {
	const created: string[] = [];
	const skipped: string[] = [];
	for (const entry of config.scaffold) {
		const target = join(projectDir, entry.path);
		if (existsSync(target)) {
			skipped.push(entry.path);
			continue;
		}
		const content =
			entry.template !== undefined
				? readFileSync(join(store, "scaffold", entry.template), "utf8")
				: (entry.content ?? "");
		mkdirSync(dirname(target), { recursive: true });
		writeFileSync(target, content);
		created.push(entry.path);
	}
	return { created, skipped };
}
