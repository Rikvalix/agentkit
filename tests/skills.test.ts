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
import { initProject } from "../src/init.ts";
import { readManifest } from "../src/manifest.ts";
import { addSkill, globalSkillsDir } from "../src/skills.ts";

function makeStore(): string {
	const store = mkdtempSync(join(tmpdir(), "agentkit-store-"));
	execFileSync("git", ["init"], { cwd: store, stdio: "pipe" });
	mkdirSync(join(store, "templates", "skills", "demo"), { recursive: true });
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
		join(store, "templates", "skills", "demo", "SKILL.md"),
		"# {{project_name}} skill\n",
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

test("addSkill injects a skill into .agents/skills of the project and records it in the manifest", () => {
	// given
	const store = makeStore();
	const project = mkdtempSync(join(tmpdir(), "agentkit-project-"));
	initProject(project, "AGENTS.md", store);
	// when
	const result = addSkill(project, store, "skills/demo", {
		vars: { project_name: "demo" },
	});
	// then
	assert.equal(result.skipped, false);
	assert.equal(
		readFileSync(
			join(project, ".agents", "skills", "demo", "SKILL.md"),
			"utf8",
		),
		"# demo skill\n",
	);
	assert.deepEqual(result.unresolved, []);
	const manifest = readManifest(project);
	assert.ok(manifest);
	const item = manifest.items.find((entry) => entry.template === "skills/demo");
	assert.ok(item);
	assert.equal(item.target, join(".agents", "skills", "demo"));
	assert.equal(manifest.items.length, 2);
});

test("addSkill --global installs into the global skills dir with an absolute target", () => {
	// given
	const store = makeStore();
	const project = mkdtempSync(join(tmpdir(), "agentkit-project-"));
	const globalDir = mkdtempSync(join(tmpdir(), "agentkit-global-"));
	process.env.AGENTKIT_GLOBAL_SKILLS = globalDir;
	try {
		// when
		const result = addSkill(project, store, "skills/demo", {
			global: true,
			vars: { project_name: "demo" },
		});
		// then
		assert.ok(existsSync(join(globalDir, "demo", "SKILL.md")));
		assert.equal(result.item.target, join(globalSkillsDir(), "demo"));
		assert.ok(!existsSync(join(project, ".agents")));
	} finally {
		delete process.env.AGENTKIT_GLOBAL_SKILLS;
	}
});

test("addSkill never overwrites an existing skill and reports skipped", () => {
	// given
	const store = makeStore();
	const project = mkdtempSync(join(tmpdir(), "agentkit-project-"));
	addSkill(project, store, "skills/demo", {});
	writeFileSync(
		join(project, ".agents", "skills", "demo", "SKILL.md"),
		"locally edited\n",
	);
	// when
	const result = addSkill(project, store, "skills/demo", {});
	// then
	assert.equal(result.skipped, true);
	assert.equal(
		readFileSync(
			join(project, ".agents", "skills", "demo", "SKILL.md"),
			"utf8",
		),
		"locally edited\n",
	);
});

test("addSkill throws on unknown template", () => {
	// given
	const store = makeStore();
	const project = mkdtempSync(join(tmpdir(), "agentkit-project-"));
	// when / then
	assert.throws(
		() => addSkill(project, store, "skills/nope", {}),
		/template not found/,
	);
});
