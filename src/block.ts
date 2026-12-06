import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { sha256 } from "./manifest.ts";

export function blockMarkers(name: string): { open: string; close: string } {
	return {
		open: `<!-- agentkit:variant:${name} -->`,
		close: `<!-- /agentkit:variant:${name} -->`,
	};
}

export function extractBlock(content: string, name: string): string | null {
	const { open, close } = blockMarkers(name);
	const start = content.indexOf(open);
	if (start === -1) return null;
	const end = content.indexOf(close, start + open.length);
	if (end === -1) return null;
	return content.slice(start + open.length, end);
}

export function blockHash(inner: string): string {
	return sha256(inner.replace(/^\n+/, "").replace(/\n+$/, ""));
}

export function upsertBlock(
	filePath: string,
	name: string,
	blockContent: string,
): void {
	const { open, close } = blockMarkers(name);
	const body = blockContent.endsWith("\n") ? blockContent : `${blockContent}\n`;
	const block = `${open}\n${body}${close}\n`;
	let content = existsSync(filePath) ? readFileSync(filePath, "utf8") : "";
	const start = content.indexOf(open);
	if (start === -1) {
		if (content.length > 0 && !content.endsWith("\n")) content += "\n";
		if (content.length > 0) content += "\n";
		content += block;
	} else {
		const end = content.indexOf(close, start + open.length);
		if (end === -1) {
			throw new Error(`unclosed variant block marker in ${filePath}: ${open}`);
		}
		content =
			content.slice(0, start) + block + content.slice(end + close.length);
	}
	mkdirSync(dirname(filePath), { recursive: true });
	writeFileSync(filePath, content);
}
