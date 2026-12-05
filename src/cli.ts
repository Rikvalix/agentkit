import { loadConfig } from "./config.ts";
import { initProject } from "./init.ts";
import { formatList, listTemplates } from "./list.ts";
import { MANIFEST_FILE } from "./manifest.ts";
import { cacheDir, repoRoot, storeRoot, updateCache } from "./store.ts";

const USAGE = `agentkit - central store for agent file templates

Usage:
  agentkit list                 List available templates, skills and variants
  agentkit update               Clone or update the local cache of the central store
  agentkit init [--claude]      Inject AGENTS.md (or CLAUDE.md) into the current project and write ${MANIFEST_FILE}
  agentkit help                 Show this help`;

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
				const flags = argv.slice(1);
				const unknown = flags.filter((flag) => flag !== "--claude");
				if (unknown.length > 0) {
					console.error(`Unknown option: ${unknown.join(", ")}`);
					process.exit(1);
				}
				const file = flags.includes("--claude") ? "CLAUDE.md" : "AGENTS.md";
				const result = initProject(process.cwd(), file, storeRoot());
				for (const item of result.injected)
					console.log(
						`injected ${item.template} -> ${item.target} (${item.sha.slice(0, 8)})`,
					);
				for (const file of result.skipped)
					console.log(`skipped ${file} (already exists)`);
				console.log(
					`manifest ${MANIFEST_FILE} written (source ${result.manifest.source}, commit ${result.manifest.commit}, ${result.manifest.items.length} item(s))`,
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
