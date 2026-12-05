import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadConfig } from "./config.ts";
import {
	type Manifest,
	type ManifestItem,
	readManifest,
	sha256,
	upsertItem,
	writeManifest,
} from "./manifest.ts";
import { applyScaffold, type ScaffoldResult } from "./scaffold.ts";
import { storeCommit } from "./store.ts";

export interface InitResult {
	injected: ManifestItem[];
	skipped: string[];
	manifest: Manifest;
	scaffold: ScaffoldResult;
}

export function initProject(
	projectDir: string,
	file: string,
	store: string,
): InitResult {
	const templatePath = join(store, "templates", file);
	if (!existsSync(templatePath)) {
		throw new Error(
			`template not found in store: templates/${file} (run "agentkit list" to see available templates)`,
		);
	}
	const content = readFileSync(templatePath, "utf8");
	const targetPath = join(projectDir, file);
	const injected: ManifestItem[] = [];
	const skipped: string[] = [];
	if (existsSync(targetPath)) {
		skipped.push(file);
	} else {
		writeFileSync(targetPath, content);
		injected.push({ template: file, target: file, sha: sha256(content) });
	}
	const config = loadConfig(store);
	const manifest = readManifest(projectDir) ?? {
		version: 1,
		source: config.source,
		commit: storeCommit(store),
		items: [],
	};
	for (const item of injected) upsertItem(manifest, item);
	writeManifest(projectDir, manifest);
	const scaffold = applyScaffold(projectDir, store, config);
	return { injected, skipped, manifest, scaffold };
}
