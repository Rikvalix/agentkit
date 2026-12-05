import {
	mkdirSync,
	readdirSync,
	readFileSync,
	rmSync,
	statSync,
	writeFileSync,
} from "node:fs";
import { basename, dirname, join } from "node:path";

const PLACEHOLDER = /\{\{\s*([a-zA-Z_][a-zA-Z0-9_]*)\s*\}\}/g;

export interface RenderResult {
	output: string;
	unresolved: string[];
}

export function renderTemplate(
	content: string,
	vars: Record<string, string>,
): RenderResult {
	const unresolved: string[] = [];
	const output = content.replace(PLACEHOLDER, (match, name: string) => {
		if (name in vars) return vars[name];
		unresolved.push(name);
		return match;
	});
	return { output, unresolved };
}

export function autoVars(projectDir: string): Record<string, string> {
	return {
		project_name: detectProjectName(projectDir) ?? basename(projectDir),
	};
}

function detectProjectName(projectDir: string): string | undefined {
	return (
		packageJsonName(projectDir) ??
		cargoName(projectDir) ??
		gradleName(projectDir)
	);
}

function packageJsonName(projectDir: string): string | undefined {
	try {
		const pkg = JSON.parse(
			readFileSync(join(projectDir, "package.json"), "utf8"),
		) as { name?: unknown };
		if (typeof pkg.name === "string" && pkg.name.length > 0) return pkg.name;
	} catch {
		// no readable package.json
	}
	return undefined;
}

function cargoName(projectDir: string): string | undefined {
	try {
		const toml = readFileSync(join(projectDir, "Cargo.toml"), "utf8");
		const packageSection = toml
			.split(/^\[/m)
			.find((section) => section.startsWith("package]"));
		const match = packageSection?.match(/^name\s*=\s*"([^"]+)"/m);
		return match?.[1];
	} catch {
		// no readable Cargo.toml
	}
	return undefined;
}

function gradleName(projectDir: string): string | undefined {
	for (const file of ["settings.gradle", "settings.gradle.kts"]) {
		try {
			const content = readFileSync(join(projectDir, file), "utf8");
			const match = content.match(/rootProject\.name\s*=\s*['"]([^'"]+)['"]/);
			if (match) return match[1];
		} catch {
			// settings file absent
		}
	}
	return undefined;
}

export function parseVarArgs(args: string[]): {
	vars: Record<string, string>;
	invalid: string[];
} {
	const vars: Record<string, string> = {};
	const invalid: string[] = [];
	for (let i = 0; i < args.length; i++) {
		const arg = args[i];
		let pair: string | undefined;
		if (arg === "--var") pair = args[++i];
		else if (arg.startsWith("--var=")) pair = arg.slice("--var=".length);
		else continue;
		const eq = pair?.indexOf("=") ?? -1;
		if (pair === undefined || eq <= 0) invalid.push(arg);
		else vars[pair.slice(0, eq)] = pair.slice(eq + 1);
	}
	return { vars, invalid };
}

export function copyTemplate(
	src: string,
	dst: string,
	vars: Record<string, string>,
): string[] {
	const unresolved: string[] = [];
	copyRendered(src, dst, vars, unresolved);
	return unresolved;
}

function copyRendered(
	src: string,
	dst: string,
	vars: Record<string, string>,
	unresolved: string[],
): void {
	if (statSync(src).isDirectory()) {
		rmSync(dst, { recursive: true, force: true });
		mkdirSync(dst, { recursive: true });
		for (const entry of readdirSync(src))
			copyRendered(join(src, entry), join(dst, entry), vars, unresolved);
		return;
	}
	const { output, unresolved: local } = renderTemplate(
		readFileSync(src, "utf8"),
		vars,
	);
	unresolved.push(...local);
	mkdirSync(dirname(dst), { recursive: true });
	writeFileSync(dst, output);
}
