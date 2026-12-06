import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export const MANIFEST_FILE = ".agentkit.json";

export interface ManifestItem {
	template: string;
	target: string;
	sha: string;
	block?: string;
}

export interface Manifest {
	version: number;
	source: string;
	commit: string;
	items: ManifestItem[];
}

export function sha256(content: string): string {
	return createHash("sha256").update(content).digest("hex");
}

export function readManifest(projectDir: string): Manifest | null {
	const path = join(projectDir, MANIFEST_FILE);
	if (!existsSync(path)) return null;
	return JSON.parse(readFileSync(path, "utf8")) as Manifest;
}

export function writeManifest(projectDir: string, manifest: Manifest): void {
	writeFileSync(
		join(projectDir, MANIFEST_FILE),
		`${JSON.stringify(manifest, null, 2)}\n`,
	);
}

export function upsertItem(manifest: Manifest, item: ManifestItem): void {
	const index = manifest.items.findIndex(
		(existing) => existing.template === item.template,
	);
	if (index === -1) manifest.items.push(item);
	else manifest.items[index] = item;
}
