import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { initProject } from "../src/init.ts";
import { readManifest } from "../src/manifest.ts";
import { mergeItem, statusProject, syncProject } from "../src/sync.ts";
import { addVariant, LOCAL_AGENTS_TARGET } from "../src/variant.ts";

function git(dir: string, args: string[]): void {
	execFileSync("git", ["-C", dir, ...args], { stdio: "pipe" });
}

function commitAll(dir: string, message: string): void {
	git(dir, ["add", "."]);
	execFileSync(
		"git",
		[
			"-C",
			dir,
			"-c",
			"user.email=t@t",
			"-c",
			"user.name=t",
			"commit",
			"-qm",
			message,
		],
		{ stdio: "pipe" },
	);
}

function makeStore(): string {
	const store = mkdtempSync(join(tmpdir(), "agentkit-store-"));
	git(store, ["init"]);
	mkdirSync(join(store, "templates", "variants", "web"), { recursive: true });
	writeFileSync(
		join(store, "agentkit.json"),
		JSON.stringify({
			name: "agentkit",
			version: "1.0.0",
			source: "github.com/Rikvalix/agentkit",
			scaffold: [],
		}),
	);
	writeFileSync(join(store, "templates", "AGENTS.md"), "# agents\n");
	writeFileSync(
		join(store, "templates", "variants", "web", "AGENTS.md"),
		"# web v1\n",
	);
	writeFileSync(
		join(store, "templates", "variants", "web", "README.md"),
		"# web readme\n",
	);
	commitAll(store, "v1");
	return store;
}

function makeProject(store: string): string {
	const project = mkdtempSync(join(tmpdir(), "agentkit-project-"));
	initProject(project, "AGENTS.md", store);
	addVariant(project, store, "web", {});
	return project;
}

function blockState(project: string) {
	const manifest = readManifest(project);
	assert.ok(manifest);
	const item = manifest.items.find(
		(entry) => entry.template === "variants/web/AGENTS.md",
	);
	assert.ok(item);
	return statusProject(project).find(
		(report) => report.item.template === "variants/web/AGENTS.md",
	);
}

test("status reports the variant block clean after add and modified when the block is edited", () => {
	// given
	const store = makeStore();
	const project = makeProject(store);
	// when / then
	assert.equal(blockState(project)?.state, "clean");
	// given: edit inside the block
	const target = join(project, LOCAL_AGENTS_TARGET);
	writeFileSync(
		target,
		readFileSync(target, "utf8").replace("# web v1", "# web local"),
	);
	// when / then
	assert.equal(blockState(project)?.state, "modified");
});

test("status stays clean when only the content outside the block changes", () => {
	// given
	const store = makeStore();
	const project = makeProject(store);
	// when
	const target = join(project, LOCAL_AGENTS_TARGET);
	writeFileSync(target, `${readFileSync(target, "utf8")}\nmy local note\n`);
	// then
	assert.equal(blockState(project)?.state, "clean");
});

test("status reports the block missing when the marker or file is gone", () => {
	// given
	const store = makeStore();
	const project = makeProject(store);
	// when
	rmSync(join(project, LOCAL_AGENTS_TARGET));
	// then
	assert.equal(blockState(project)?.state, "missing");
});

test("sync updates only the variant block and preserves the rest of AGENTS.local.md", () => {
	// given
	const store = makeStore();
	const project = makeProject(store);
	const target = join(project, LOCAL_AGENTS_TARGET);
	writeFileSync(target, `${readFileSync(target, "utf8")}\nmy local note\n`);
	writeFileSync(
		join(store, "templates", "variants", "web", "AGENTS.md"),
		"# web v2\n",
	);
	commitAll(store, "v2");
	// when
	const reports = syncProject(project, store, { vars: {} });
	// then
	const report = reports.find(
		(entry) => entry.item.template === "variants/web/AGENTS.md",
	);
	assert.equal(report?.action, "updated");
	const local = readFileSync(target, "utf8");
	assert.match(local, /# web v2/);
	assert.match(local, /my local note/);
	assert.equal(local.split("<!-- agentkit:variant:web -->").length - 1, 1);
	assert.equal(blockState(project)?.state, "clean");
});

test("sync --restore re-creates the block when AGENTS.local.md was deleted", () => {
	// given
	const store = makeStore();
	const project = makeProject(store);
	rmSync(join(project, LOCAL_AGENTS_TARGET));
	// when
	const reports = syncProject(project, store, { restore: true, vars: {} });
	// then
	const report = reports.find(
		(entry) => entry.item.template === "variants/web/AGENTS.md",
	);
	assert.equal(report?.action, "restored");
	const local = readFileSync(join(project, LOCAL_AGENTS_TARGET), "utf8");
	assert.match(local, /# web v1/);
	assert.ok(existsSync(join(project, "README.md")));
});

test("sync keeps a locally edited block unless forced", () => {
	// given
	const store = makeStore();
	const project = makeProject(store);
	const target = join(project, LOCAL_AGENTS_TARGET);
	writeFileSync(
		target,
		readFileSync(target, "utf8").replace("# web v1", "# web local"),
	);
	writeFileSync(
		join(store, "templates", "variants", "web", "AGENTS.md"),
		"# web v2\n",
	);
	commitAll(store, "v2");
	// when
	const reports = syncProject(project, store, { vars: {} });
	// then
	const report = reports.find(
		(entry) => entry.item.template === "variants/web/AGENTS.md",
	);
	assert.equal(report?.action, "kept");
	assert.match(readFileSync(target, "utf8"), /# web local/);
	// when forced
	syncProject(project, store, { force: true, vars: {} });
	// then
	assert.match(readFileSync(target, "utf8"), /# web v2/);
});

test("merge merges the variant block content without touching the rest of the file", () => {
	// given
	const store = makeStore();
	const project = makeProject(store);
	const target = join(project, LOCAL_AGENTS_TARGET);
	writeFileSync(target, `${readFileSync(target, "utf8")}\nmy local note\n`);
	writeFileSync(
		join(store, "templates", "variants", "web", "AGENTS.md"),
		"# web v1\n\nupstream addition\n",
	);
	commitAll(store, "v2");
	// when
	const result = mergeItem(project, store, "variants/web/AGENTS.md");
	// then
	assert.equal(result.conflicts, 0);
	const local = readFileSync(target, "utf8");
	assert.match(local, /upstream addition/);
	assert.match(local, /my local note/);
	assert.equal(local.split("<!-- agentkit:variant:web -->").length - 1, 1);
	assert.equal(blockState(project)?.state, "clean");
});
