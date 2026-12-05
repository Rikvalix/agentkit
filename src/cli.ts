import { loadConfig } from "./config.ts";
import { formatList, listTemplates } from "./list.ts";
import { cacheDir, repoRoot, updateCache } from "./store.ts";

const USAGE = `agentkit - central store for agent file templates

Usage:
  agentkit list     List available templates, skills and variants
  agentkit update   Clone or update the local cache of the central store
  agentkit help     Show this help`;

export function main(argv: string[]): void {
	const command = argv[0];
	const root = repoRoot();
	try {
		switch (command) {
			case "list":
				console.log(formatList(listTemplates(root)));
				return;
			case "update": {
				const result = updateCache(loadConfig(root));
				console.log(`${result.action} ${cacheDir()} at ${result.commit}`);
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
