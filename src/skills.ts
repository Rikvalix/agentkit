import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join, resolve } from "node:path";
import { loadOrCreateManifest } from "./init.ts";
import { type ManifestItem, upsertItem, writeManifest } from "./manifest.ts";
import { hashPath } from "./paths.ts";
import { copyTemplate } from "./template.ts";

export function globalSkillsDir(): string {
	return (
		process.env.AGENTKIT_GLOBAL_SKILLS ?? join(homedir(), ".agents", "skills")
	);
}

export interface AddSkillOptions {
	global?: boolean;
	vars?: Record<string, string>;
}

export interface AddSkillResult {
	item: ManifestItem;
	skipped: boolean;
	unresolved: string[];
}

export function addSkill(
	projectDir: string,
	store: string,
	templateRel: string,
	options: AddSkillOptions,
): AddSkillResult {
	const templatePath = join(store, "templates", templateRel);
	if (!existsSync(templatePath)) {
		throw new Error(
			`template not found in store: templates/${templateRel} (run "agentkit list" to see available templates)`,
		);
	}
	const target = skillTarget(templateRel, options.global ?? false);
	const targetAbs = resolve(projectDir, target);
	if (existsSync(targetAbs)) {
		const manifest = loadOrCreateManifest(projectDir, store);
		const existing = manifest.items.find(
			(item) => item.template === templateRel,
		);
		return {
			item: existing ?? {
				template: templateRel,
				target,
				sha: hashPath(targetAbs),
			},
			skipped: true,
			unresolved: [],
		};
	}
	const unresolved = copyTemplate(templatePath, targetAbs, options.vars ?? {});
	const item: ManifestItem = {
		template: templateRel,
		target,
		sha: hashPath(targetAbs),
	};
	const manifest = loadOrCreateManifest(projectDir, store);
	upsertItem(manifest, item);
	writeManifest(projectDir, manifest);
	return { item, skipped: false, unresolved };
}

function skillTarget(templateRel: string, global: boolean): string {
	if (templateRel.startsWith("skills/")) {
		const name = basename(templateRel);
		return global
			? join(globalSkillsDir(), name)
			: join(".agents", "skills", name);
	}
	return basename(templateRel);
}
