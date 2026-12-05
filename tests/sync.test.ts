import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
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
	mkdirSync(join(store, "templates"), { recursive: true });
	writeFileSync(
		join(store, "agentkit.json"),
		JSON.stringify({
			name: "agentkit",
			version: "1.0.0",
			source: "github.com/Rikvalix/agentkit",
			scaffold: [],
		}),
	);
	writeFileSync(join(store, "templates", "AGENTS.md"), "# v1\n");
	commitAll(store, "v1");
	return store;
}

function makeProjectWithInit(store: string): string {
	const project = mkdtempSync(join(tmpdir(), "agentkit-project-"));
	initProject(project, "AGENTS.md", store);
	return project;
}

test("status reports clean right after init", () => {
	// given
	const store = makeStore();
	const project = makeProjectWithInit(store);
	// when
	const reports = statusProject(project);
	// then
	assert.equal(reports[0].state, "clean");
});

test("sync updates a locally unchanged file from the central store", () => {
	// given
	const store = makeStore();
	const project = makeProjectWithInit(store);
	writeFileSync(join(store, "templates", "AGENTS.md"), "# v2\n");
	commitAll(store, "v2");
	// when
	const reports = syncProject(project, store, {});
	// then
	assert.equal(reports[0].action, "updated");
	assert.equal(readFileSync(join(project, "AGENTS.md"), "utf8"), "# v2\n");
	const manifest = readManifest(project);
	assert.ok(manifest);
	assert.equal(
		manifest.commit,
		execFileSync("git", ["-C", store, "rev-parse", "--short", "HEAD"], {
			encoding: "utf8",
		}).trim(),
	);
});

test("sync keeps local modifications unless --force", () => {
	// given
	const store = makeStore();
	const project = makeProjectWithInit(store);
	writeFileSync(join(store, "templates", "AGENTS.md"), "# v2\n");
	commitAll(store, "v2");
	writeFileSync(join(project, "AGENTS.md"), "# local edit\n");
	// when
	const kept = syncProject(project, store, {});
	// then
	assert.equal(kept[0].action, "kept");
	assert.equal(
		readFileSync(join(project, "AGENTS.md"), "utf8"),
		"# local edit\n",
	);
	// when
	const forced = syncProject(project, store, { force: true });
	// then
	assert.equal(forced[0].action, "forced");
	assert.equal(readFileSync(join(project, "AGENTS.md"), "utf8"), "# v2\n");
});

test("sync reports a deleted file and --restore brings it back", () => {
	// given
	const store = makeStore();
	const project = makeProjectWithInit(store);
	rmSync(join(project, "AGENTS.md"));
	// when
	const missing = statusProject(project);
	// then
	assert.equal(missing[0].state, "missing");
	// when
	const restored = syncProject(project, store, { restore: true });
	// then
	assert.equal(restored[0].action, "restored");
	assert.equal(readFileSync(join(project, "AGENTS.md"), "utf8"), "# v1\n");
});

test("merge combines local and central changes without conflict", () => {
	// given
	const store = makeStore();
	writeFileSync(join(store, "templates", "AGENTS.md"), "# v1\nmiddle\nend\n");
	commitAll(store, "v1 multi-line");
	const project = makeProjectWithInit(store);
	writeFileSync(join(project, "AGENTS.md"), "# v1\nlocal middle\nend\n");
	writeFileSync(
		join(store, "templates", "AGENTS.md"),
		"# v1\nmiddle\nend\ncentral line\n",
	);
	commitAll(store, "v2 central append");
	// when
	const result = mergeItem(project, store, "AGENTS.md");
	// then
	assert.equal(result.conflicts, 0);
	const merged = readFileSync(join(project, "AGENTS.md"), "utf8");
	assert.ok(merged.includes("local middle"));
	assert.ok(merged.includes("central line"));
});

test("merge reports conflicts and leaves markers in the file", () => {
	// given
	const store = makeStore();
	const project = makeProjectWithInit(store);
	writeFileSync(join(project, "AGENTS.md"), "local version\n");
	writeFileSync(join(store, "templates", "AGENTS.md"), "central version\n");
	commitAll(store, "v2");
	// when
	const result = mergeItem(project, store, "AGENTS.md");
	// then
	assert.ok(result.conflicts > 0);
	assert.match(
		readFileSync(join(project, "AGENTS.md"), "utf8"),
		/<<<<<<< local/,
	);
});
