import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { formatList, listTemplates } from "../src/list.ts";

test("listTemplates groups files, skills and variants", () => {
	// given
	const root = mkdtempSync(join(tmpdir(), "agentkit-list-"));
	const templates = join(root, "templates");
	mkdirSync(join(templates, "skills", "brainstorming"), { recursive: true });
	mkdirSync(join(templates, "variants", "nuxt-app"), { recursive: true });
	writeFileSync(join(templates, "AGENTS.md"), "# template");
	writeFileSync(join(templates, ".gitkeep"), "");
	// when
	const list = listTemplates(root);
	// then
	assert.deepEqual(list.files, ["AGENTS.md"]);
	assert.deepEqual(list.skills, ["brainstorming"]);
	assert.deepEqual(list.variants, ["nuxt-app"]);
});

test("listTemplates returns empty lists when templates/ is missing", () => {
	// given
	const root = mkdtempSync(join(tmpdir(), "agentkit-list-"));
	// when
	const list = listTemplates(root);
	// then
	assert.deepEqual(list, { files: [], skills: [], variants: [] });
});

test("formatList renders sections and marks empty ones", () => {
	// given
	const rendered = formatList({
		files: ["AGENTS.md"],
		skills: [],
		variants: [],
	});
	// when / then
	assert.match(rendered, /Files:\n {2}AGENTS\.md/);
	assert.match(rendered, /Skills:\n {2}\(none\)/);
});
