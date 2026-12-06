import { createInterface } from "node:readline";
import { loadConfig } from "./config.ts";
import { applyVariant, initProject, listVariantFiles } from "./init.ts";
import { formatList, listTemplates } from "./list.ts";
import { MANIFEST_FILE, readManifest } from "./manifest.ts";
import { applyScaffold } from "./scaffold.ts";
import { addSkill } from "./skills.ts";
import { cacheDir, repoRoot, storeRoot, updateCache } from "./store.ts";
import { mergeItem, statusProject, syncProject } from "./sync.ts";
import { autoVars, parseVarArgs } from "./template.ts";
import { addVariant } from "./variant.ts";

const USAGE = `agentkit - central store for agent file templates

Usage:
  agentkit list                  List available templates, skills and variants
  agentkit update                Clone or update the local cache of the central store
  agentkit init [options]        Inject AGENTS.md (or CLAUDE.md) into the current project, scaffold docs/, write ${MANIFEST_FILE}
    --claude                     Inject CLAUDE.md instead of AGENTS.md
    --variant <name>             Inject the files of templates/variants/<name>/ instead
    --skill <names>              Comma-separated skills to inject (repeatable), e.g. --skill a,b
    --interactive                Prompt for the skills to inject
    --global                     Install skills into the global skills directory instead of the project
    --var k=v                    Template variable (repeatable)
  agentkit add [options]           Add skills, variants or agent templates to an initialized project
    --skill <names>                Comma-separated skills (repeatable), e.g. --skill a,b
    --variant <names>              Comma-separated variants (repeatable); AGENTS.md goes to docs/AGENTS.local.md, other files to the project root
    --agent-template <names>       Comma-separated agent templates (repeatable), e.g. --agent-template AGENTS.md
    --global                       Install skills into the global skills directory instead of the project
    --var k=v                      Template variable (repeatable)
  agentkit sync [--force] [--restore] [--var k=v]
                                 Reapply central templates per the manifest (never loses local changes)
  agentkit status                Show which manifest items are modified or missing locally
  agentkit merge <template>      Three-way merge of a locally modified item with the central version
  agentkit help                  Show this help`;

interface ParsedArgs {
	flags: string[];
	values: Record<string, string[]>;
	varArgs: string[];
	unknown: string[];
}

function pushValue(
	values: Record<string, string[]>,
	key: string,
	value: string,
): void {
	const list = values[key] ?? [];
	list.push(value);
	values[key] = list;
}

function parseArgs(
	args: string[],
	booleanFlags: string[],
	valueFlags: string[] = [],
): ParsedArgs {
	const flags: string[] = [];
	const values: Record<string, string[]> = {};
	const varArgs: string[] = [];
	const unknown: string[] = [];
	for (let i = 0; i < args.length; i++) {
		const arg = args[i];
		if (arg === "--var") {
			varArgs.push(arg, args[i + 1] ?? "");
			i++;
			continue;
		}
		if (arg.startsWith("--var=")) {
			varArgs.push(arg);
			continue;
		}
		if (valueFlags.includes(arg)) {
			pushValue(values, arg, args[i + 1] ?? "");
			i++;
			continue;
		}
		const inlineFlag = arg.startsWith("--")
			? arg.slice(0, arg.indexOf("="))
			: undefined;
		if (inlineFlag && inlineFlag !== arg && valueFlags.includes(inlineFlag)) {
			pushValue(values, inlineFlag, arg.slice(arg.indexOf("=") + 1));
			continue;
		}
		if (booleanFlags.includes(arg)) flags.push(arg);
		else unknown.push(arg);
	}
	return { flags, values, varArgs, unknown };
}

function projectVars(varArgs: string[]): Record<string, string> {
	const { vars, invalid } = parseVarArgs(varArgs);
	if (invalid.length > 0) {
		console.error(
			`Invalid --var (expected --var name=value): ${invalid.join(", ")}`,
		);
		process.exit(1);
	}
	return { ...autoVars(process.cwd()), ...vars };
}

function printUnresolved(target: string, unresolved: string[]): void {
	for (const name of unresolved)
		console.log(`warning: unresolved placeholder {{${name}}} in ${target}`);
}

function failUnknown(unknown: string[]): void {
	if (unknown.length > 0) {
		console.error(`Unknown option: ${unknown.join(", ")}`);
		process.exit(1);
	}
}

async function promptSkills(store: string): Promise<string[]> {
	const skills = listTemplates(store).skills;
	if (skills.length === 0) return [];
	console.log("Available skills:");
	skills.forEach((skill, index) => {
		console.log(`  ${index + 1}) ${skill}`);
	});
	const rl = createInterface({ input: process.stdin, output: process.stdout });
	const answer = await new Promise<string>((resolvePromise) =>
		rl.question(
			"Skills to inject (numbers or names, comma-separated, empty for none): ",
			resolvePromise,
		),
	);
	rl.close();
	const tokens = answer
		.split(",")
		.map((token) => token.trim())
		.filter(Boolean);
	const selected = new Set<string>();
	for (const token of tokens) {
		const byNumber = skills[Number(token) - 1];
		selected.add(byNumber ?? token);
	}
	return [...selected].filter((name) => skills.includes(name));
}

function selectedSkills(
	values: Record<string, string[]>,
	interactive: boolean,
	store: string,
): Promise<string[]> {
	const fromFlags = splitNames(values["--skill"]);
	if (interactive)
		return promptSkills(store).then((picked) => [
			...new Set([...fromFlags, ...picked]),
		]);
	return Promise.resolve(fromFlags);
}

function splitNames(values: string[] | undefined): string[] {
	return (values ?? [])
		.flatMap((value) => value.split(","))
		.map((name) => name.trim())
		.filter(Boolean);
}

function failLegacyAdd(unknown: string[]): never {
	console.error("agentkit add no longer accepts raw template paths:");
	for (const token of unknown) {
		const hint = token.startsWith("skills/")
			? `--skill ${token.slice("skills/".length)}`
			: token.startsWith("variants/")
				? `--variant ${token.slice("variants/".length)}`
				: `--agent-template ${token}`;
		console.error(`  "${token}" -> agentkit add ${hint}`);
	}
	console.error(
		"Use --skill <names>, --variant <names> or --agent-template <names> (see agentkit help)",
	);
	process.exit(1);
}

export async function main(argv: string[]): Promise<void> {
	const command = argv[0];
	const root = repoRoot();
	try {
		switch (command) {
			case "list":
				console.log(formatList(listTemplates(storeRoot())));
				return;
			case "update": {
				const result = updateCache(loadConfig(root));
				console.log(`${result.action} ${cacheDir()} at ${result.commit}`);
				return;
			}
			case "init": {
				const { flags, values, varArgs, unknown } = parseArgs(
					argv.slice(1),
					["--claude", "--interactive", "--global"],
					["--skill", "--variant"],
				);
				failUnknown(unknown);
				const store = storeRoot();
				const vars = projectVars(varArgs);
				const variant = values["--variant"]?.[0];
				if (variant) {
					listVariantFiles(store, variant);
					const result = applyVariant(process.cwd(), store, variant, vars);
					for (const item of result.injected) {
						console.log(
							`injected ${item.template} -> ${item.target} (${item.sha.slice(0, 8)})`,
						);
						printUnresolved(item.target, result.unresolved);
					}
					for (const file of result.skipped)
						console.log(`skipped ${file} (already exists)`);
					const scaffold = applyScaffold(
						process.cwd(),
						store,
						loadConfig(store),
					);
					for (const path of scaffold.created)
						console.log(`scaffolded ${path}`);
					for (const path of scaffold.skipped)
						console.log(`scaffold skipped ${path} (already exists)`);
				} else {
					const file = flags.includes("--claude") ? "CLAUDE.md" : "AGENTS.md";
					const result = initProject(process.cwd(), file, store, vars);
					for (const item of result.injected) {
						console.log(
							`injected ${item.template} -> ${item.target} (${item.sha.slice(0, 8)})`,
						);
						printUnresolved(item.target, result.unresolved);
					}
					for (const file of result.skipped)
						console.log(`skipped ${file} (already exists)`);
					for (const path of result.scaffold.created)
						console.log(`scaffolded ${path}`);
					for (const path of result.scaffold.skipped)
						console.log(`scaffold skipped ${path} (already exists)`);
				}
				const skills = await selectedSkills(
					values,
					flags.includes("--interactive"),
					store,
				);
				for (const skill of skills) {
					const result = addSkill(process.cwd(), store, `skills/${skill}`, {
						global: flags.includes("--global"),
						vars,
					});
					console.log(
						result.skipped
							? `skipped skills/${skill} (already exists at ${result.item.target})`
							: `injected skills/${skill} -> ${result.item.target} (${result.item.sha.slice(0, 8)})`,
					);
					printUnresolved(result.item.target, result.unresolved);
				}
				const manifest = readManifest(process.cwd());
				if (manifest) {
					console.log(
						`manifest ${MANIFEST_FILE} written (source ${manifest.source}, commit ${manifest.commit}, ${manifest.items.length} item(s))`,
					);
				}
				return;
			}
			case "add": {
				const { flags, values, varArgs, unknown } = parseArgs(
					argv.slice(1),
					["--global"],
					["--skill", "--variant", "--agent-template"],
				);
				if (unknown.length > 0) failLegacyAdd(unknown);
				const store = storeRoot();
				const available = listTemplates(store);
				const requests = [
					{
						flag: "--skill",
						prefix: "skills/",
						available: available.skills,
						names: splitNames(values["--skill"]),
					},
					{
						flag: "--variant",
						prefix: "variants/",
						available: available.variants,
						names: splitNames(values["--variant"]),
					},
					{
						flag: "--agent-template",
						prefix: "",
						available: available.files,
						names: splitNames(values["--agent-template"]),
					},
				].filter((request) => request.names.length > 0);
				if (requests.length === 0) {
					console.error(
						"Usage: agentkit add (--skill <names> | --variant <names> | --agent-template <names>) [--global] [--var k=v]",
					);
					process.exit(1);
				}
				for (const request of requests) {
					for (const name of request.names) {
						if (!request.available.includes(name)) {
							console.error(
								`Unknown ${request.flag} name: ${name} (available: ${request.available.join(", ") || "none"})`,
							);
							process.exit(1);
						}
					}
				}
				const vars = projectVars(varArgs);
				const global = flags.includes("--global");
				for (const request of requests) {
					if (request.flag === "--variant") {
						for (const name of request.names) {
							const result = addVariant(process.cwd(), store, name, { vars });
							for (const item of result.injected) {
								console.log(
									`injected ${item.template} -> ${item.target}${item.block ? ` (block ${item.block})` : ""} (${item.sha.slice(0, 8)})`,
								);
							}
							for (const file of result.skipped)
								console.log(
									`skipped variants/${name}/${file} (already exists)`,
								);
							for (const placeholder of new Set(result.unresolved))
								console.log(
									`warning: unresolved placeholder {{${placeholder}}} in variants/${name}`,
								);
						}
						continue;
					}
					for (const name of request.names) {
						const template = `${request.prefix}${name}`;
						const result = addSkill(process.cwd(), store, template, {
							global,
							vars,
						});
						console.log(
							result.skipped
								? `skipped ${template} (already exists at ${result.item.target})`
								: `injected ${template} -> ${result.item.target} (${result.item.sha.slice(0, 8)})`,
						);
						printUnresolved(result.item.target, result.unresolved);
					}
				}
				return;
			}
			case "sync": {
				const { flags, varArgs, unknown } = parseArgs(argv.slice(1), [
					"--force",
					"--restore",
				]);
				failUnknown(unknown);
				if (!process.env.AGENTKIT_STORE) updateCache(loadConfig(root));
				const reports = syncProject(process.cwd(), storeRoot(), {
					force: flags.includes("--force"),
					restore: flags.includes("--restore"),
					vars: projectVars(varArgs),
				});
				printReports(reports);
				return;
			}
			case "status": {
				const reports = statusProject(process.cwd());
				for (const report of reports)
					console.log(`${report.state.padEnd(9)} ${report.item.target}`);
				return;
			}
			case "merge": {
				const template = argv[1];
				if (!template) {
					console.error("Usage: agentkit merge <template>");
					process.exit(1);
				}
				const result = mergeItem(process.cwd(), storeRoot(), template);
				console.log(
					result.conflicts === 0
						? `merged ${template} (no conflicts)`
						: `merged ${template} with ${result.conflicts} conflict(s) left in place`,
				);
				return;
			}
			case "help":
			case "--help":
			case "-h":
			case undefined:
				console.log(USAGE);
				return;
			default:
				console.error(`Unknown command: ${command}`);
				console.error(USAGE);
				process.exit(1);
		}
	} catch (error) {
		console.error(error instanceof Error ? error.message : String(error));
		process.exit(1);
	}
}

function printReports(
	reports: {
		item: { target: string };
		state: string;
		action: string;
		unresolved: string[];
	}[],
): void {
	for (const report of reports) {
		console.log(
			`${report.action.padEnd(16)} ${report.item.target} (${report.state})`,
		);
		printUnresolved(report.item.target, report.unresolved);
	}
	const counts = new Map<string, number>();
	for (const report of reports)
		counts.set(report.action, (counts.get(report.action) ?? 0) + 1);
	console.log(
		`sync done: ${[...counts.entries()].map(([action, count]) => `${count} ${action}`).join(", ")}`,
	);
}
