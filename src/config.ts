import { readFileSync } from "node:fs";

export interface ScaffoldEntry {
	path: string;
	template?: string;
	content?: string;
}

export interface AgentkitConfig {
	name: string;
	version: string;
	source: string;
	scaffold: ScaffoldEntry[];
}

const REQUIRED_STRING_FIELDS = ["name", "version", "source"] as const;

export function loadConfig(repoRoot: string): AgentkitConfig {
	const raw = readFileSync(`${repoRoot}/agentkit.json`, "utf8");
	const parsed = JSON.parse(raw) as Record<string, unknown>;
	for (const field of REQUIRED_STRING_FIELDS) {
		if (
			typeof parsed[field] !== "string" ||
			(parsed[field] as string).length === 0
		) {
			throw new Error(
				`agentkit.json: field "${field}" must be a non-empty string`,
			);
		}
	}
	if (parsed.scaffold === undefined) parsed.scaffold = [];
	if (!Array.isArray(parsed.scaffold)) {
		throw new Error('agentkit.json: field "scaffold" must be an array');
	}
	return parsed as unknown as AgentkitConfig;
}
