import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { loadConfig } from "../src/config.ts";
import { initProject } from "../src/init.ts";
import { readManifest } from "../src/manifest.ts";
import { applyScaffold } from "../src/scaffold.ts";

function makeStore(): string {
	const store = mkdtempSync(join(tmpdir(), "agentkit-store-"));
	writeFileSync(
		join(store, "agentkit.json"),
		JSON.stringify({
			name: "agentkit",
			version: "1.0.0",
			source: "github.com/Rikvalix/agentkit",
			scaffold: [
				{ path: "docs/AGENTS.local.md", template: "AGENTS.local.md" },
				{ path: "docs/ADR/.gitkeep", content: "" },
			],
		}),
	);
	mkdirSync(join(store, "templates"), { recursive: true });
	mkdirSync(join(store, "scaffold"), { recursive: true });
	writeFileSync(join(store, "templates", "AGENTS.md"), "# agents\n");
	writeFileSync(
		join(store, "scaffold", "AGENTS.local.md"),
		"# local skeleton\n",
	);
	return store;
}

test("applyScaffold creates docs/AGENTS.local.md and docs/ADR/.gitkeep", () => {
	// given
	const store = makeStore();
	const project = mkdtempSync(join(tmpdir(), "agentkit-project-"));
	// when
	const result = applyScaffold(project, store, loadConfig(store));
	// then
	assert.deepEqual(result.created.sort(), [
		"docs/ADR/.gitkeep",
		"docs/AGENTS.local.md",
	]);
	assert.equal(
		readFileSync(join(project, "docs", "AGENTS.local.md"), "utf8"),
		"# local skeleton\n",
	);
	assert.ok(existsSync(join(project, "docs", "ADR", ".gitkeep")));
});

test("applyScaffold never overwrites existing files", () => {
	// given
	const store = makeStore();
	const project = mkdtempSync(join(tmpdir(), "agentkit-project-"));
	mkdirSync(join(project, "docs"), { recursive: true });
	writeFileSync(join(project, "docs", "AGENTS.local.md"), "edited locally\n");
	// when
	const result = applyScaffold(project, store, loadConfig(store));
	// then
	assert.deepEqual(result.skipped, ["docs/AGENTS.local.md"]);
	assert.equal(
		readFileSync(join(project, "docs", "AGENTS.local.md"), "utf8"),
		"edited locally\n",
	);
});

test("init scaffolds docs/ but never lists AGENTS.local.md in the manifest", () => {
	// given
	const store = makeStore();
	const project = mkdtempSync(join(tmpdir(), "agentkit-project-"));
	execFileSync("git", ["init"], { cwd: store, stdio: "pipe" });
	execFileSync("git", ["-C", store, "add", "."], { stdio: "pipe" });
	execFileSync(
		"git",
		[
			"-C",
			store,
			"-c",
			"user.email=t@t",
			"-c",
			"user.name=t",
			"commit",
			"-qm",
			"init",
		],
		{ stdio: "pipe" },
	);
	// when
	const result = initProject(project, "AGENTS.md", store);
	// then
	assert.ok(existsSync(join(project, "docs", "AGENTS.local.md")));
	assert.ok(existsSync(join(project, "docs", "ADR", ".gitkeep")));
	assert.deepEqual(
		result.manifest.items.map((item) => item.template),
		["AGENTS.md"],
	);
	const manifest = readManifest(project);
	assert.ok(manifest);
	assert.ok(manifest.commit !== "unknown");
});
