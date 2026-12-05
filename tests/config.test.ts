import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { loadConfig } from "../src/config.ts";

function tempRootWithConfig(config: unknown): string {
	const dir = mkdtempSync(join(tmpdir(), "agentkit-config-"));
	writeFileSync(join(dir, "agentkit.json"), JSON.stringify(config));
	return dir;
}

test("loadConfig parses a valid agentkit.json", () => {
	// given
	const dir = tempRootWithConfig({
		name: "agentkit",
		version: "1.0.0",
		source: "github.com/x/y",
		scaffold: [],
	});
	// when
	const config = loadConfig(dir);
	// then
	assert.equal(config.name, "agentkit");
	assert.equal(config.source, "github.com/x/y");
	assert.deepEqual(config.scaffold, []);
});

test("loadConfig defaults scaffold to an empty array", () => {
	// given
	const dir = tempRootWithConfig({
		name: "agentkit",
		version: "1.0.0",
		source: "github.com/x/y",
	});
	// when
	const config = loadConfig(dir);
	// then
	assert.deepEqual(config.scaffold, []);
});

test("loadConfig rejects a missing required field", () => {
	// given
	const dir = tempRootWithConfig({ name: "agentkit" });
	// when / then
	assert.throws(() => loadConfig(dir), /"version"/);
});

test("loadConfig rejects invalid JSON", () => {
	// given
	const dir = mkdtempSync(join(tmpdir(), "agentkit-config-"));
	writeFileSync(join(dir, "agentkit.json"), "{ not json");
	// when / then
	assert.throws(() => loadConfig(dir));
});
