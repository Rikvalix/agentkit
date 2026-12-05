import { createHash } from "node:crypto";
import {
	cpSync,
	existsSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	rmSync,
	statSync,
} from "node:fs";
import { dirname, join } from "node:path";

export function hashPath(path: string): string {
	if (!existsSync(path)) throw new Error(`path not found: ${path}`);
	if (!statSync(path).isDirectory()) {
		return createHash("sha256").update(readFileSync(path)).digest("hex");
	}
	const hash = createHash("sha256");
	for (const entry of readdirSync(path).sort()) {
		if (entry === ".git") continue;
		hash.update(entry);
		hash.update("\0");
		hash.update(hashPath(join(path, entry)));
	}
	return hash.digest("hex");
}

export function copyPath(src: string, dst: string): void {
	if (statSync(src).isDirectory()) {
		rmSync(dst, { recursive: true, force: true });
		mkdirSync(dst, { recursive: true });
		for (const entry of readdirSync(src))
			copyPath(join(src, entry), join(dst, entry));
		return;
	}
	mkdirSync(dirname(dst), { recursive: true });
	cpSync(src, dst);
}
