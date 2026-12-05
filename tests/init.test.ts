import assert from "node:assert/strict";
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
import { initProject } from "../src/init.ts";
import { MANIFEST_FILE, readManifest, sha256 } from "../src/manifest.ts";

function makeStore(withClaude = false): string {
	const store = mkdtempSync(join(tmpdir(), "agentkit-store-"));
	writeFileSync(
		join(store, "agentkit.json"),
		JSON.stringify({
			name: "agentkit",
			version: "1.0.0",
			source: "github.com/Rikvalix/ai_template",
			scaffold: [],
		}),
	);
	mkdirSync(join(store, "templates"), { recursive: true });
	writeFileSync(join(store, "templates", "AGENTS.md"), "# agents template\n");
	if (withClaude)
		writeFileSync(join(store, "templates", "CLAUDE.md"), "# claude template\n");
	return store;
}

function makeProject(): string {
	return mkdtempSync(join(tmpdir(), "agentkit-project-"));
}

test("init injects AGENTS.md and writes the manifest with sha and source", () => {
	// given
	const store = makeStore();
	const project = makeProject();
	// when
	const result = initProject(project, "AGENTS.md", store);
	// then
	assert.equal(
		readFileSync(join(project, "AGENTS.md"), "utf8"),
		"# agents template\n",
	);
	assert.deepEqual(result.skipped, []);
	const manifest = readManifest(project);
	assert.ok(manifest);
	assert.equal(manifest.version, 1);
	assert.equal(manifest.source, "github.com/Rikvalix/ai_template");
	assert.equal(manifest.items.length, 1);
	assert.equal(manifest.items[0].template, "AGENTS.md");
	assert.equal(manifest.items[0].sha, sha256("# agents template\n"));
	assert.ok(existsSync(join(project, MANIFEST_FILE)));
});

test("init never overwrites an existing file and reports it as skipped", () => {
	// given
	const store = makeStore();
	const project = makeProject();
	initProject(project, "AGENTS.md", store);
	writeFileSync(join(project, "AGENTS.md"), "locally modified\n");
	// when
	const result = initProject(project, "AGENTS.md", store);
	// then
	assert.equal(
		readFileSync(join(project, "AGENTS.md"), "utf8"),
		"locally modified\n",
	);
	assert.deepEqual(result.injected, []);
	assert.deepEqual(result.skipped, ["AGENTS.md"]);
});

test("init --claude injects CLAUDE.md and merges into the existing manifest", () => {
	// given
	const store = makeStore(true);
	const project = makeProject();
	initProject(project, "AGENTS.md", store);
	// when
	const result = initProject(project, "CLAUDE.md", store);
	// then
	assert.equal(
		readFileSync(join(project, "CLAUDE.md"), "utf8"),
		"# claude template\n",
	);
	assert.equal(result.manifest.items.length, 2);
	assert.deepEqual(
		result.manifest.items.map((item) => item.template),
		["AGENTS.md", "CLAUDE.md"],
	);
});

test("init throws when the template does not exist in the store", () => {
	// given
	const store = makeStore();
	const project = makeProject();
	// when / then
	assert.throws(
		() => initProject(project, "CLAUDE.md", store),
		/template not found/,
	);
});
