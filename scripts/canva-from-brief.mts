#!/usr/bin/env npx tsx
/**
 * Print a ready-to-paste Cursor prompt from a Canva design brief JSON.
 * Usage: npx tsx scripts/canva-from-brief.mts output/images/<jobId>/canva-design-brief.json
 *
 * Does not call Canva — use Cursor Agent + Canva MCP after OAuth.
 */

import { readFile } from "node:fs/promises";
import path from "node:path";

const file = process.argv[2];
if (!file) {
  console.error(
    "Usage: npx tsx scripts/canva-from-brief.mts <path-to-canva-design-brief.json>",
  );
  process.exit(1);
}

const abs = path.resolve(file);
const raw = await readFile(abs, "utf8");
const brief = JSON.parse(raw) as {
  cursorPrompt?: string;
  mcpChecklist?: string[];
  jobs?: Array<{ suggestedCanvaPrompt?: string }>;
  note?: string;
};

console.log("--- Canva MCP (Cursor chat) ---");
console.log(brief.note ?? "Designs via Canva MCP in Cursor");
console.log("");
console.log("--- Paste into Agent ---");
console.log(brief.cursorPrompt ?? brief.jobs?.[0]?.suggestedCanvaPrompt ?? "");
console.log("");
console.log("--- Checklist ---");
for (const step of brief.mcpChecklist ?? []) {
  console.log(`- [ ] ${step}`);
}
