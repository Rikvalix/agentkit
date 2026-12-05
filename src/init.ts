import {
	existsSync,
	readdirSync,
	readFileSync,
	statSync,
	writeFileSync,
} from "node:fs";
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
import { renderTemplate } from "./template.ts";

export interface InitResult {
	injected: ManifestItem[];
	skipped: string[];
	manifest: Manifest;
	scaffold: ScaffoldResult;
	unresolved: string[];
}

export function loadOrCreateManifest(
	projectDir: string,
	store: string,
): Manifest {
	const existing = readManifest(projectDir);
	if (existing) return existing;
	const config = loadConfig(store);
	return {
		version: 1,
		source: config.source,
		commit: storeCommit(store),
		items: [],
	};
}

export function initProject(
	projectDir: string,
	file: string,
	store: string,
	vars: Record<string, string> = {},
): InitResult {
	const templatePath = join(store, "templates", file);
	if (!existsSync(templatePath)) {
		throw new Error(
			`template not found in store: templates/${file} (run "agentkit list" to see available templates)`,
		);
	}
	const { output, unresolved } = renderTemplate(
		readFileSync(templatePath, "utf8"),
		vars,
	);
	const targetPath = join(projectDir, file);
	const injected: ManifestItem[] = [];
	const skipped: string[] = [];
	if (existsSync(targetPath)) {
		skipped.push(file);
	} else {
		writeFileSync(targetPath, output);
		injected.push({ template: file, target: file, sha: sha256(output) });
	}
	const config = loadConfig(store);
	const manifest = loadOrCreateManifest(projectDir, store);
	for (const item of injected) upsertItem(manifest, item);
	writeManifest(projectDir, manifest);
	const scaffold = applyScaffold(projectDir, store, config);
	return { injected, skipped, manifest, scaffold, unresolved };
}

export function listVariantFiles(store: string, variant: string): string[] {
	const variantDir = join(store, "templates", "variants", variant);
	if (!existsSync(variantDir) || !statSync(variantDir).isDirectory()) {
		throw new Error(
			`variant not found in store: templates/variants/${variant} (run "agentkit list" to see available variants)`,
		);
	}
	return readdirSync(variantDir)
		.filter(
			(entry) =>
				!entry.startsWith(".") && statSync(join(variantDir, entry)).isFile(),
		)
		.sort();
}

export interface VariantResult {
	injected: ManifestItem[];
	skipped: string[];
	unresolved: string[];
}

export function applyVariant(
	projectDir: string,
	store: string,
	variant: string,
	vars: Record<string, string> = {},
): VariantResult {
	const files = listVariantFiles(store, variant);
	const injected: ManifestItem[] = [];
	const skipped: string[] = [];
	const unresolved: string[] = [];
	const manifest = loadOrCreateManifest(projectDir, store);
	for (const file of files) {
		const templateRel = join("variants", variant, file);
		const { output, unresolved: local } = renderTemplate(
			readFileSync(join(store, "templates", templateRel), "utf8"),
			vars,
		);
		unresolved.push(...local);
		const targetPath = join(projectDir, file);
		if (existsSync(targetPath)) {
			skipped.push(file);
			continue;
		}
		writeFileSync(targetPath, output);
		const item: ManifestItem = {
			template: templateRel.split("\\").join("/"),
			target: file,
			sha: sha256(output),
		};
		upsertItem(manifest, item);
		injected.push(item);
	}
	writeManifest(projectDir, manifest);
	return { injected, skipped, unresolved };
}
