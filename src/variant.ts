import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { blockHash, extractBlock, upsertBlock } from "./block.ts";
import { listVariantFiles, loadOrCreateManifest } from "./init.ts";
import { type ManifestItem, upsertItem, writeManifest } from "./manifest.ts";
import { hashPath } from "./paths.ts";
import { renderTemplate } from "./template.ts";

export const VARIANT_AGENTS_FILE = "AGENTS.md";
export const LOCAL_AGENTS_TARGET = join("docs", "AGENTS.local.md");

export interface AddVariantOptions {
	vars?: Record<string, string>;
}

export interface AddVariantResult {
	injected: ManifestItem[];
	skipped: string[];
	unresolved: string[];
}

export function addVariant(
	projectDir: string,
	store: string,
	name: string,
	options: AddVariantOptions,
): AddVariantResult {
	const files = listVariantFiles(store, name);
	const manifest = loadOrCreateManifest(projectDir, store);
	const injected: ManifestItem[] = [];
	const skipped: string[] = [];
	const unresolved: string[] = [];
	for (const file of files) {
		const templateRel = `variants/${name}/${file}`;
		const { output, unresolved: local } = renderTemplate(
			readFileSync(join(store, "templates", templateRel), "utf8"),
			options.vars ?? {},
		);
		unresolved.push(...local);
		const item =
			file === VARIANT_AGENTS_FILE
				? injectVariantBlock(projectDir, templateRel, name, output)
				: injectVariantFile(projectDir, templateRel, file, output, skipped);
		if (item) {
			upsertItem(manifest, item);
			injected.push(item);
		}
	}
	writeManifest(projectDir, manifest);
	return { injected, skipped, unresolved };
}

function injectVariantBlock(
	projectDir: string,
	templateRel: string,
	name: string,
	output: string,
): ManifestItem {
	const targetAbs = resolve(projectDir, LOCAL_AGENTS_TARGET);
	upsertBlock(targetAbs, name, output);
	const inner = extractBlock(readFileSync(targetAbs, "utf8"), name) ?? "";
	return {
		template: templateRel,
		target: LOCAL_AGENTS_TARGET,
		block: name,
		sha: blockHash(inner),
	};
}

function injectVariantFile(
	projectDir: string,
	templateRel: string,
	file: string,
	output: string,
	skipped: string[],
): ManifestItem | null {
	const targetAbs = resolve(projectDir, file);
	if (existsSync(targetAbs)) {
		skipped.push(file);
		return null;
	}
	mkdirSync(dirname(targetAbs), { recursive: true });
	writeFileSync(targetAbs, output);
	return { template: templateRel, target: file, sha: hashPath(targetAbs) };
}
