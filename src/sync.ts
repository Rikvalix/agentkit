import { execFileSync } from "node:child_process";
import {
	cpSync,
	existsSync,
	mkdtempSync,
	readFileSync,
	statSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import {
	MANIFEST_FILE,
	type ManifestItem,
	readManifest,
	writeManifest,
} from "./manifest.ts";
import { copyPath, hashPath } from "./paths.ts";
import { storeCommit } from "./store.ts";
import { copyTemplate } from "./template.ts";

export type ItemState = "clean" | "modified" | "missing";
export type SyncAction =
	| "updated"
	| "kept"
	| "forced"
	| "restored"
	| "missing"
	| "up-to-date"
	| "removed-upstream";

export interface ItemReport {
	item: ManifestItem;
	state: ItemState;
	action: SyncAction;
	unresolved: string[];
}

export interface SyncOptions {
	force?: boolean;
	restore?: boolean;
	vars?: Record<string, string>;
}

function requireManifest(projectDir: string) {
	const manifest = readManifest(projectDir);
	if (!manifest)
		throw new Error(
			`${MANIFEST_FILE} not found in ${projectDir} (run "agentkit init" first)`,
		);
	return manifest;
}

export function itemState(projectDir: string, item: ManifestItem): ItemState {
	const target = resolve(projectDir, item.target);
	if (!existsSync(target)) return "missing";
	return hashPath(target) === item.sha ? "clean" : "modified";
}

export function statusProject(projectDir: string): ItemReport[] {
	const manifest = requireManifest(projectDir);
	return manifest.items.map((item) => ({
		item,
		state: itemState(projectDir, item),
		action: "up-to-date",
		unresolved: [],
	}));
}

export function syncProject(
	projectDir: string,
	store: string,
	options: SyncOptions,
): ItemReport[] {
	const manifest = requireManifest(projectDir);
	const vars = options.vars ?? {};
	const reports: ItemReport[] = [];
	for (const item of manifest.items) {
		const templatePath = join(store, "templates", item.template);
		if (!existsSync(templatePath)) {
			reports.push({
				item,
				state: "missing",
				action: "removed-upstream",
				unresolved: [],
			});
			continue;
		}
		const renderDir = mkdtempSync(join(tmpdir(), "agentkit-render-"));
		const renderedPath = join(renderDir, "rendered");
		const unresolved = copyTemplate(templatePath, renderedPath, vars);
		const renderedHash = hashPath(renderedPath);
		const state = itemState(projectDir, item);
		const target = resolve(projectDir, item.target);
		if (state === "missing") {
			if (options.restore) {
				copyPath(renderedPath, target);
				item.sha = renderedHash;
				reports.push({ item, state, action: "restored", unresolved });
			} else {
				reports.push({ item, state, action: "missing", unresolved });
			}
			continue;
		}
		if (state === "clean") {
			if (renderedHash === item.sha) {
				reports.push({ item, state, action: "up-to-date", unresolved });
			} else {
				copyPath(renderedPath, target);
				item.sha = renderedHash;
				reports.push({ item, state, action: "updated", unresolved });
			}
			continue;
		}
		if (options.force) {
			copyPath(renderedPath, target);
			item.sha = renderedHash;
			reports.push({ item, state, action: "forced", unresolved });
		} else {
			reports.push({ item, state, action: "kept", unresolved });
		}
	}
	manifest.commit = storeCommit(store);
	writeManifest(projectDir, manifest);
	return reports;
}

export interface MergeResult {
	conflicts: number;
}

export function mergeItem(
	projectDir: string,
	store: string,
	template: string,
): MergeResult {
	const manifest = requireManifest(projectDir);
	const item = manifest.items.find((entry) => entry.template === template);
	if (!item) throw new Error(`no manifest item for template: ${template}`);
	const target = resolve(projectDir, item.target);
	if (!existsSync(target))
		throw new Error(
			`target missing: ${item.target} (use "agentkit sync --restore")`,
		);
	const theirs = join(store, "templates", template);
	if (!existsSync(theirs))
		throw new Error(`template removed from store: templates/${template}`);
	if (statSync(theirs).isDirectory())
		throw new Error(
			`merge supports file templates only, not directories: ${template}`,
		);
	const base = gitShow(store, manifest.commit, `templates/${template}`);
	if (base === null)
		throw new Error(
			`cannot read base version at commit ${manifest.commit} from the store`,
		);
	const dir = mkdtempSync(join(tmpdir(), "agentkit-merge-"));
	const basePath = join(dir, "base");
	const oursPath = join(dir, "ours");
	const theirsPath = join(dir, "theirs");
	writeFileSync(basePath, base);
	cpSync(target, oursPath);
	cpSync(theirs, theirsPath);
	let output: string;
	let conflicts: number;
	try {
		output = execFileSync(
			"git",
			[
				"merge-file",
				"-p",
				"-L",
				"local",
				"-L",
				"base",
				"-L",
				"central",
				oursPath,
				basePath,
				theirsPath,
			],
			{
				encoding: "utf8",
			},
		);
		conflicts = 0;
	} catch (error) {
		const failure = error as { stdout?: string | Buffer; status?: number };
		output = failure.stdout?.toString() ?? readFileSync(target, "utf8");
		conflicts = failure.status ?? 1;
	}
	writeFileSync(target, output);
	item.sha = hashPath(target);
	writeManifest(projectDir, manifest);
	return { conflicts };
}

function gitShow(store: string, commit: string, path: string): string | null {
	try {
		return execFileSync("git", ["-C", store, "show", `${commit}:${path}`], {
			encoding: "utf8",
			stdio: "pipe",
		});
	} catch {
		try {
			execFileSync(
				"git",
				["-C", store, "fetch", "--depth", "1", "origin", commit],
				{ stdio: "pipe" },
			);
			return execFileSync("git", ["-C", store, "show", `${commit}:${path}`], {
				encoding: "utf8",
				stdio: "pipe",
			});
		} catch {
			return null;
		}
	}
}
