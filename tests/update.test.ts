import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import type { AgentkitConfig } from "../src/config.ts";
import { cacheDir, updateCache } from "../src/store.ts";

function git(dir: string, args: string[]): void {
	execFileSync("git", ["-C", dir, ...args], { stdio: "pipe" });
}

function gitConfig(dir: string, args: string[]): void {
	execFileSync(
		"git",
		[
			"-C",
			dir,
			"-c",
			"user.email=test@example.com",
			"-c",
			"user.name=test",
			...args,
		],
		{ stdio: "pipe" },
	);
}

function makeRemoteWithOneCommit(): string {
	const remote = join(
		mkdtempSync(join(tmpdir(), "agentkit-remote-")),
		"remote.git",
	);
	execFileSync("git", ["init", "--bare", remote], { stdio: "pipe" });
	const seed = join(mkdtempSync(join(tmpdir(), "agentkit-seed-")), "seed");
	execFileSync("git", ["init", seed], { stdio: "pipe" });
	writeFileSync(join(seed, "agentkit.json"), "{}");
	git(seed, ["add", "."]);
	gitConfig(seed, ["commit", "-m", "initial"]);
	git(seed, ["push", remote, "HEAD"]);
	return remote;
}

function configFor(remote: string): AgentkitConfig {
	return { name: "agentkit", version: "1.0.0", source: remote, scaffold: [] };
}

test("updateCache clones then pulls the central store", () => {
	// given
	const remote = makeRemoteWithOneCommit();
	const work = mkdtempSync(join(tmpdir(), "agentkit-cache-"));
	process.env.AGENTKIT_SOURCE = remote;
	process.env.AGENTKIT_CACHE = join(work, "repo");
	try {
		// when
		const first = updateCache(configFor(remote));
		// then
		assert.equal(first.action, "cloned");
		assert.ok(existsSync(join(cacheDir(), ".git")));
		// given
		const seed = join(mkdtempSync(join(tmpdir(), "agentkit-seed2-")), "seed");
		execFileSync("git", ["clone", remote, seed], { stdio: "pipe" });
		writeFileSync(join(seed, "agentkit.json"), '{"v":2}');
		git(seed, ["add", "."]);
		gitConfig(seed, ["commit", "-m", "bump"]);
		git(seed, ["push", "origin", "HEAD"]);
		// when
		const second = updateCache(configFor(remote));
		// then
		assert.equal(second.action, "pulled");
		assert.notEqual(second.commit, first.commit);
	} finally {
		delete process.env.AGENTKIT_SOURCE;
		delete process.env.AGENTKIT_CACHE;
	}
});
