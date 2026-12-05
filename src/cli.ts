import { loadConfig } from "./config.ts";
import { initProject } from "./init.ts";
import { formatList, listTemplates } from "./list.ts";
import { MANIFEST_FILE } from "./manifest.ts";
import { cacheDir, repoRoot, storeRoot, updateCache } from "./store.ts";
import { mergeItem, statusProject, syncProject } from "./sync.ts";
import { autoVars, parseVarArgs } from "./template.ts";

const USAGE = `agentkit - central store for agent file templates

Usage:
  agentkit list                        List available templates, skills and variants
  agentkit update                      Clone or update the local cache of the central store
  agentkit init [--claude] [--var k=v] Inject AGENTS.md (or CLAUDE.md) into the current project and write ${MANIFEST_FILE}
  agentkit sync [--force] [--restore] [--var k=v]  Reapply central templates per the manifest (never loses local changes)
  agentkit status                      Show which manifest items are modified or missing locally
  agentkit merge <template>            Three-way merge of a locally modified item with the central version
  agentkit help                        Show this help`;

interface ParsedArgs {
	flags: string[];
	varArgs: string[];
	unknown: string[];
}

function parseArgs(args: string[], allowed: string[]): ParsedArgs {
	const flags: string[] = [];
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
		if (allowed.includes(arg)) flags.push(arg);
		else unknown.push(arg);
	}
	return { flags, varArgs, unknown };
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

export function main(argv: string[]): void {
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
				const { flags, varArgs, unknown } = parseArgs(argv.slice(1), [
					"--claude",
				]);
				if (unknown.length > 0) {
					console.error(`Unknown option: ${unknown.join(", ")}`);
					process.exit(1);
				}
				const file = flags.includes("--claude") ? "CLAUDE.md" : "AGENTS.md";
				const vars = projectVars(varArgs);
				const result = initProject(process.cwd(), file, storeRoot(), vars);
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
				console.log(
					`manifest ${MANIFEST_FILE} written (source ${result.manifest.source}, commit ${result.manifest.commit}, ${result.manifest.items.length} item(s))`,
				);
				return;
			}
			case "sync": {
				const { flags, varArgs, unknown } = parseArgs(argv.slice(1), [
					"--force",
					"--restore",
				]);
				if (unknown.length > 0) {
					console.error(`Unknown option: ${unknown.join(", ")}`);
					process.exit(1);
				}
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
