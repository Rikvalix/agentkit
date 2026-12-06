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
import { main } from "../src/cli.ts";
import { initProject } from "../src/init.ts";
import { readManifest } from "../src/manifest.ts";

class ExitError extends Error {
	code: number;
	constructor(code: number) {
		super(`process.exit(${code})`);
		this.code = code;
	}
}

interface CliResult {
	code: number;
	out: string;
	err: string;
}

async function runCli(args: string[]): Promise<CliResult> {
	const out: string[] = [];
	const err: string[] = [];
	const origLog = console.log;
	const origError = console.error;
	const origExit = process.exit;
	console.log = (...parts: unknown[]) => {
		out.push(parts.join(" "));
	};
	console.error = (...parts: unknown[]) => {
		err.push(parts.join(" "));
	};
	process.exit = ((code = 0) => {
		throw new ExitError(code);
	}) as typeof process.exit;
	let code = 0;
	try {
		await main(args);
	} catch (error) {
		if (error instanceof ExitError) code = error.code;
		else throw error;
	} finally {
		console.log = origLog;
		console.error = origError;
		process.exit = origExit;
	}
	return { code, out: out.join("\n"), err: err.join("\n") };
}

function makeStore(): string {
	const store = mkdtempSync(join(tmpdir(), "agentkit-store-"));
	execFileSync("git", ["init"], { cwd: store, stdio: "pipe" });
	mkdirSync(join(store, "templates", "skills", "demo"), { recursive: true });
	mkdirSync(join(store, "templates", "skills", "other"), { recursive: true });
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
	writeFileSync(join(store, "templates", "CLAUDE.md"), "# claude\n");
	writeFileSync(
		join(store, "templates", "skills", "demo", "SKILL.md"),
		"# {{project_name}} skill\n",
	);
	writeFileSync(
		join(store, "templates", "skills", "other", "SKILL.md"),
		"# other\n",
	);
	writeFileSync(
		join(store, "templates", "variants", "web", "README.md"),
		"# web variant\n",
	);
	writeFileSync(
		join(store, "templates", "variants", "web", "AGENTS.md"),
		"# web agents {{project_name}}\n",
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

async function withProject(
	fn: (project: string) => Promise<void>,
): Promise<void> {
	const store = makeStore();
	const project = mkdtempSync(join(tmpdir(), "agentkit-project-"));
	initProject(project, "AGENTS.md", store);
	process.env.AGENTKIT_STORE = store;
	const cwd = process.cwd();
	process.chdir(project);
	try {
		await fn(project);
	} finally {
		process.chdir(cwd);
		delete process.env.AGENTKIT_STORE;
	}
}

test("add --skill installs comma-separated skills and records them in the manifest", async () => {
	await withProject(async (project) => {
		// given / when
		const result = await runCli(["add", "--skill", "demo,other"]);
		// then
		assert.equal(result.code, 0);
		assert.ok(
			existsSync(join(project, ".agents", "skills", "demo", "SKILL.md")),
		);
		assert.ok(
			existsSync(join(project, ".agents", "skills", "other", "SKILL.md")),
		);
		assert.match(result.out, /injected skills\/demo -> /);
		assert.match(result.out, /injected skills\/other -> /);
		const manifest = readManifest(project);
		assert.ok(manifest);
		const templates = manifest.items.map((item) => item.template).sort();
		assert.deepEqual(templates, ["AGENTS.md", "skills/demo", "skills/other"]);
	});
});

test("add --skill is repeatable", async () => {
	await withProject(async (project) => {
		// given / when
		const result = await runCli(["add", "--skill", "demo", "--skill", "other"]);
		// then
		assert.equal(result.code, 0);
		assert.ok(
			existsSync(join(project, ".agents", "skills", "demo", "SKILL.md")),
		);
		assert.ok(
			existsSync(join(project, ".agents", "skills", "other", "SKILL.md")),
		);
	});
});

test("add --variant stores AGENTS.md as a block in docs/AGENTS.local.md and other files at the project root", async () => {
	await withProject(async (project) => {
		// given / when
		const result = await runCli([
			"add",
			"--variant",
			"web",
			"--var",
			"project_name=demo",
		]);
		// then
		assert.equal(result.code, 0);
		assert.ok(!existsSync(join(project, "web")));
		assert.equal(
			readFileSync(join(project, "README.md"), "utf8"),
			"# web variant\n",
		);
		const rootAgents = readFileSync(join(project, "AGENTS.md"), "utf8");
		assert.ok(!rootAgents.includes("web agents"));
		const local = readFileSync(
			join(project, "docs", "AGENTS.local.md"),
			"utf8",
		);
		assert.match(local, /<!-- agentkit:variant:web -->/);
		assert.match(local, /<!-- \/agentkit:variant:web -->/);
		assert.match(local, /# web agents demo/);
		const manifest = readManifest(project);
		assert.ok(manifest);
		const blockItem = manifest.items.find(
			(entry) => entry.template === "variants/web/AGENTS.md",
		);
		assert.ok(blockItem);
		assert.equal(blockItem.target, join("docs", "AGENTS.local.md"));
		assert.equal(blockItem.block, "web");
		const fileItem = manifest.items.find(
			(entry) => entry.template === "variants/web/README.md",
		);
		assert.ok(fileItem);
		assert.equal(fileItem.target, "README.md");
		assert.equal(fileItem.block, undefined);
	});
});

test("add --variant is idempotent: a second run replaces the block instead of duplicating it", async () => {
	await withProject(async (project) => {
		// given
		await runCli(["add", "--variant", "web"]);
		// when
		const result = await runCli(["add", "--variant", "web"]);
		// then
		assert.equal(result.code, 0);
		const local = readFileSync(
			join(project, "docs", "AGENTS.local.md"),
			"utf8",
		);
		assert.equal(local.split("<!-- agentkit:variant:web -->").length - 1, 1);
	});
});

test("add --variant skips variant files that already exist at the project root", async () => {
	await withProject(async (project) => {
		// given
		writeFileSync(join(project, "README.md"), "my own readme\n");
		// when
		const result = await runCli(["add", "--variant", "web"]);
		// then
		assert.equal(result.code, 0);
		assert.equal(
			readFileSync(join(project, "README.md"), "utf8"),
			"my own readme\n",
		);
		assert.match(
			result.out,
			/skipped variants\/web\/README.md \(already exists\)/,
		);
	});
});

test("add --agent-template installs the file at the project root", async () => {
	await withProject(async (project) => {
		// given / when
		const result = await runCli(["add", "--agent-template", "CLAUDE.md"]);
		// then
		assert.equal(result.code, 0);
		assert.equal(
			readFileSync(join(project, "CLAUDE.md"), "utf8"),
			"# claude\n",
		);
		const manifest = readManifest(project);
		assert.ok(manifest);
		assert.ok(manifest.items.some((entry) => entry.template === "CLAUDE.md"));
	});
});

test("add combines categories in a single invocation", async () => {
	await withProject(async (project) => {
		// given / when
		const result = await runCli([
			"add",
			"--skill",
			"demo",
			"--agent-template",
			"CLAUDE.md",
		]);
		// then
		assert.equal(result.code, 0);
		assert.ok(
			existsSync(join(project, ".agents", "skills", "demo", "SKILL.md")),
		);
		assert.ok(existsSync(join(project, "CLAUDE.md")));
	});
});

test("add --skill --global installs into the global skills directory", async () => {
	await withProject(async (project) => {
		// given
		const globalDir = mkdtempSync(join(tmpdir(), "agentkit-global-"));
		process.env.AGENTKIT_GLOBAL_SKILLS = globalDir;
		try {
			// when
			const result = await runCli(["add", "--skill", "demo", "--global"]);
			// then
			assert.equal(result.code, 0);
			assert.ok(existsSync(join(globalDir, "demo", "SKILL.md")));
			assert.ok(!existsSync(join(project, ".agents")));
		} finally {
			delete process.env.AGENTKIT_GLOBAL_SKILLS;
		}
	});
});

test("add --var renders placeholders in the installed files", async () => {
	await withProject(async (project) => {
		// given / when
		const result = await runCli([
			"add",
			"--skill",
			"demo",
			"--var",
			"project_name=hello",
		]);
		// then
		assert.equal(result.code, 0);
		assert.equal(
			readFileSync(
				join(project, ".agents", "skills", "demo", "SKILL.md"),
				"utf8",
			),
			"# hello skill\n",
		);
	});
});

test("add never overwrites an existing item and reports skipped", async () => {
	await withProject(async () => {
		// given
		await runCli(["add", "--skill", "demo"]);
		// when
		const result = await runCli(["add", "--skill", "demo"]);
		// then
		assert.equal(result.code, 0);
		assert.match(result.out, /skipped skills\/demo \(already exists at /);
	});
});

test("add rejects a legacy raw template path with a flag hint", async () => {
	await withProject(async (project) => {
		// given / when
		const result = await runCli(["add", "skills/demo"]);
		// then
		assert.equal(result.code, 1);
		assert.match(result.err, /no longer accepts raw template paths/);
		assert.match(result.err, /agentkit add --skill demo/);
		assert.ok(!existsSync(join(project, ".agents")));
	});
});

test("add rejects a legacy variants/ path with the --variant hint", async () => {
	await withProject(async () => {
		// given / when
		const result = await runCli(["add", "variants/web"]);
		// then
		assert.equal(result.code, 1);
		assert.match(result.err, /agentkit add --variant web/);
	});
});

test("add without any category flag prints usage and exits 1", async () => {
	await withProject(async () => {
		// given / when
		const result = await runCli(["add"]);
		// then
		assert.equal(result.code, 1);
		assert.match(result.err, /Usage: agentkit add /);
	});
});

test("add rejects an unknown skill name and lists available skills", async () => {
	await withProject(async () => {
		// given / when
		const result = await runCli(["add", "--skill", "nope"]);
		// then
		assert.equal(result.code, 1);
		assert.match(result.err, /Unknown --skill name: nope/);
		assert.match(result.err, /demo, other/);
	});
});
