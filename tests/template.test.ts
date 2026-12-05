import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { initProject } from "../src/init.ts";
import { readManifest, sha256 } from "../src/manifest.ts";
import { syncProject } from "../src/sync.ts";
import {
	autoVars,
	copyTemplate,
	parseVarArgs,
	renderTemplate,
} from "../src/template.ts";

test("renderTemplate replaces known placeholders and reports unknown ones", () => {
	// given
	const content = "# {{project_name}} -- {{missing}}\n";
	// when
	const { output, unresolved } = renderTemplate(content, {
		project_name: "demo",
	});
	// then
	assert.equal(output, "# demo -- {{missing}}\n");
	assert.deepEqual(unresolved, ["missing"]);
});

test("autoVars prefers package.json name and falls back to the directory name", () => {
	// given
	const withPkg = mkdtempSync(join(tmpdir(), "demo-proj-"));
	writeFileSync(
		join(withPkg, "package.json"),
		JSON.stringify({ name: "pkg-name" }),
	);
	const withoutPkg = mkdtempSync(join(tmpdir(), "fallback-name-"));
	// when / then
	assert.equal(autoVars(withPkg).project_name, "pkg-name");
	assert.ok(autoVars(withoutPkg).project_name.startsWith("fallback-name-"));
});

test("autoVars detects the crate name from Cargo.toml [package]", () => {
	// given
	const dir = mkdtempSync(join(tmpdir(), "cargo-proj-"));
	writeFileSync(
		join(dir, "Cargo.toml"),
		'[package]\nname = "my-crate"\nversion = "0.1.0"\n\n[dependencies]\nserde = "1"\n',
	);
	// when / then
	assert.equal(autoVars(dir).project_name, "my-crate");
});

test("autoVars detects the project name from settings.gradle and settings.gradle.kts", () => {
	// given
	const groovy = mkdtempSync(join(tmpdir(), "gradle-proj-"));
	writeFileSync(
		join(groovy, "settings.gradle"),
		"rootProject.name = 'my-app'\n",
	);
	const kts = mkdtempSync(join(tmpdir(), "gradle-kts-proj-"));
	writeFileSync(
		join(kts, "settings.gradle.kts"),
		'rootProject.name = "kts-app"\n',
	);
	// when / then
	assert.equal(autoVars(groovy).project_name, "my-app");
	assert.equal(autoVars(kts).project_name, "kts-app");
});

test("autoVars precedence: package.json over Cargo.toml over Gradle", () => {
	// given
	const dir = mkdtempSync(join(tmpdir(), "multi-proj-"));
	writeFileSync(
		join(dir, "package.json"),
		JSON.stringify({ name: "pkg-wins" }),
	);
	writeFileSync(join(dir, "Cargo.toml"), '[package]\nname = "crate-name"\n');
	writeFileSync(
		join(dir, "settings.gradle"),
		"rootProject.name = 'gradle-name'\n",
	);
	// when / then
	assert.equal(autoVars(dir).project_name, "pkg-wins");
	// given
	const dir2 = mkdtempSync(join(tmpdir(), "multi-proj2-"));
	writeFileSync(join(dir2, "Cargo.toml"), '[package]\nname = "crate-wins"\n');
	writeFileSync(
		join(dir2, "settings.gradle"),
		"rootProject.name = 'gradle-name'\n",
	);
	// when / then
	assert.equal(autoVars(dir2).project_name, "crate-wins");
});

test("parseVarArgs accepts --var k=v and --var=k=v, rejects invalid", () => {
	// given / when
	const { vars, invalid } = parseVarArgs([
		"--var",
		"a=1",
		"--var=b=2",
		"--var",
		"broken",
	]);
	// then
	assert.deepEqual(vars, { a: "1", b: "2" });
	assert.equal(invalid.length, 1);
});

test("copyTemplate renders files inside directories", () => {
	// given
	const src = mkdtempSync(join(tmpdir(), "agentkit-src-"));
	mkdirSync(join(src, "sub"), { recursive: true });
	writeFileSync(join(src, "SKILL.md"), "# {{project_name}}\n");
	writeFileSync(join(src, "sub", "note.md"), "by {{project_name}}\n");
	const dst = join(mkdtempSync(join(tmpdir(), "agentkit-dst-")), "out");
	// when
	const unresolved = copyTemplate(src, dst, { project_name: "demo" });
	// then
	assert.deepEqual(unresolved, []);
	assert.equal(readFileSync(join(dst, "SKILL.md"), "utf8"), "# demo\n");
	assert.equal(readFileSync(join(dst, "sub", "note.md"), "utf8"), "by demo\n");
});

function makeStore(template: string): string {
	const store = mkdtempSync(join(tmpdir(), "agentkit-store-"));
	execFileSync("git", ["init"], { cwd: store, stdio: "pipe" });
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
	writeFileSync(join(store, "templates", "AGENTS.md"), template);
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

test("init renders placeholders and stores the rendered sha in the manifest", () => {
	// given
	const store = makeStore("# {{project_name}}\n");
	const project = mkdtempSync(join(tmpdir(), "agentkit-project-"));
	// when
	const result = initProject(project, "AGENTS.md", store, {
		project_name: "demo",
	});
	// then
	assert.equal(readFileSync(join(project, "AGENTS.md"), "utf8"), "# demo\n");
	assert.deepEqual(result.unresolved, []);
	const manifest = readManifest(project);
	assert.ok(manifest);
	assert.equal(manifest.items[0].sha, sha256("# demo\n"));
});

test("sync re-renders the central template with the project vars", () => {
	// given
	const store = makeStore("# {{project_name}} v1\n");
	const project = mkdtempSync(join(tmpdir(), "agentkit-project-"));
	initProject(project, "AGENTS.md", store, { project_name: "demo" });
	writeFileSync(
		join(store, "templates", "AGENTS.md"),
		"# {{project_name}} v2\n",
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
			"v2",
		],
		{ stdio: "pipe" },
	);
	// when
	const reports = syncProject(project, store, {
		vars: { project_name: "demo" },
	});
	// then
	assert.equal(reports[0].action, "updated");
	assert.equal(readFileSync(join(project, "AGENTS.md"), "utf8"), "# demo v2\n");
});

test("sync reports unresolved placeholders without failing", () => {
	// given
	const store = makeStore("# {{project_name}} / {{team}}\n");
	const project = mkdtempSync(join(tmpdir(), "agentkit-project-"));
	initProject(project, "AGENTS.md", store, {
		project_name: "demo",
		team: "core",
	});
	writeFileSync(
		join(store, "templates", "AGENTS.md"),
		"# {{project_name}} / {{team}} / {{env}}\n",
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
			"v2",
		],
		{ stdio: "pipe" },
	);
	// when
	const reports = syncProject(project, store, {
		vars: { project_name: "demo", team: "core" },
	});
	// then
	assert.equal(reports[0].action, "updated");
	assert.deepEqual(reports[0].unresolved, ["env"]);
	assert.equal(
		readFileSync(join(project, "AGENTS.md"), "utf8"),
		"# demo / core / {{env}}\n",
	);
});
