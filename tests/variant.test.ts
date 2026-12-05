import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { applyVariant, listVariantFiles } from "../src/init.ts";
import { readManifest, sha256 } from "../src/manifest.ts";

function makeStore(): string {
	const store = mkdtempSync(join(tmpdir(), "agentkit-store-"));
	execFileSync("git", ["init"], { cwd: store, stdio: "pipe" });
	mkdirSync(join(store, "templates", "variants", "nuxt-app"), {
		recursive: true,
	});
	writeFileSync(
		join(store, "agentkit.json"),
		JSON.stringify({
			name: "agentkit",
			version: "1.0.0",
			source: "github.com/Rikvalix/agentkit",
			scaffold: [],
		}),
	);
	writeFileSync(
		join(store, "templates", "variants", "nuxt-app", "AGENTS.md"),
		"# {{project_name}} nuxt\n",
	);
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
			"v1",
		],
		{ stdio: "pipe" },
	);
	return store;
}

test("listVariantFiles lists the files of a variant and rejects unknown variants", () => {
	// given
	const store = makeStore();
	// when / then
	assert.deepEqual(listVariantFiles(store, "nuxt-app"), ["AGENTS.md"]);
	assert.throws(() => listVariantFiles(store, "nope"), /variant not found/);
});

test("applyVariant injects variant files rendered and records them in the manifest", () => {
	// given
	const store = makeStore();
	const project = mkdtempSync(join(tmpdir(), "agentkit-project-"));
	// when
	const result = applyVariant(project, store, "nuxt-app", {
		project_name: "demo",
	});
	// then
	assert.equal(
		readFileSync(join(project, "AGENTS.md"), "utf8"),
		"# demo nuxt\n",
	);
	assert.deepEqual(result.skipped, []);
	const manifest = readManifest(project);
	assert.ok(manifest);
	assert.equal(manifest.items.length, 1);
	assert.equal(manifest.items[0].template, "variants/nuxt-app/AGENTS.md");
	assert.equal(manifest.items[0].sha, sha256("# demo nuxt\n"));
});

test("applyVariant never overwrites an existing file", () => {
	// given
	const store = makeStore();
	const project = mkdtempSync(join(tmpdir(), "agentkit-project-"));
	writeFileSync(join(project, "AGENTS.md"), "mine\n");
	// when
	const result = applyVariant(project, store, "nuxt-app", {});
	// then
	assert.deepEqual(result.skipped, ["AGENTS.md"]);
	assert.equal(readFileSync(join(project, "AGENTS.md"), "utf8"), "mine\n");
});
