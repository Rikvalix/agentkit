import { existsSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

export interface TemplateList {
	files: string[];
	skills: string[];
	variants: string[];
}

export function listTemplates(repoRoot: string): TemplateList {
	const templatesDir = join(repoRoot, "templates");
	const list: TemplateList = { files: [], skills: [], variants: [] };
	if (!existsSync(templatesDir)) return list;
	for (const entry of readdirSync(templatesDir).sort()) {
		if (entry.startsWith(".")) continue;
		if (statSync(join(templatesDir, entry)).isDirectory()) continue;
		list.files.push(entry);
	}
	list.skills = subdirs(join(templatesDir, "skills"));
	list.variants = subdirs(join(templatesDir, "variants"));
	return list;
}

function subdirs(dir: string): string[] {
	if (!existsSync(dir)) return [];
	return readdirSync(dir)
		.filter(
			(entry) =>
				!entry.startsWith(".") && statSync(join(dir, entry)).isDirectory(),
		)
		.sort();
}

export function formatList(list: TemplateList): string {
	const lines: string[] = ["Files:"];
	pushSection(lines, list.files);
	lines.push("", "Skills:");
	pushSection(lines, list.skills);
	lines.push("", "Variants:");
	pushSection(lines, list.variants);
	return lines.join("\n");
}

function pushSection(lines: string[], items: string[]): void {
	if (items.length === 0) {
		lines.push("  (none)");
		return;
	}
	for (const item of items) lines.push(`  ${item}`);
}
