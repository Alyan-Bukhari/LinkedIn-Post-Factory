#!/usr/bin/env npx tsx
/**
 * Print ready-to-run Canva MCP tool args from a Factory design brief.
 *
 * Usage:
 *   npx tsx scripts/canva-design-and-export.mts output/images/<jobId>/canva-design-brief.json
 *   npx tsx scripts/canva-design-and-export.mts <jobId>
 *
 * This does NOT call Canva — paste the printed prompt into Cursor Agent chat
 * with user-Canva MCP connected (OAuth). Flow:
 *   generate-design → create-design-from-candidate → get-export-formats → export-design
 */

import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

const arg = process.argv[2];
if (!arg) {
  console.error(
    "Usage: npx tsx scripts/canva-design-and-export.mts <brief.json|jobId>",
  );
  process.exit(1);
}

function resolveBriefPath(input: string): string {
  if (input.endsWith(".json") || input.includes("/") || input.includes("\\")) {
    return path.resolve(input);
  }
  return path.join(ROOT, "output", "images", input, "canva-design-brief.json");
}

const abs = resolveBriefPath(arg);
if (!existsSync(abs)) {
  console.error(`Brief not found: ${abs}`);
  console.error("Generate with images first (IMAGE_PROVIDER=canva recommended).");
  process.exit(1);
}

const raw = await readFile(abs, "utf8");
const brief = JSON.parse(raw) as {
  cursorPrompt?: string;
  mcpChecklist?: string[];
  mcpToolArgs?: Record<string, unknown>;
  workflow?: string;
  note?: string;
  jobs?: Array<{ suggestedCanvaPrompt?: string }>;
};

console.log("=== Canva MCP workflow (Cursor Agent) ===");
console.log(brief.note ?? "Designs via Canva MCP in Cursor");
console.log(`Workflow: ${brief.workflow ?? "generate-design → export-design"}`);
console.log("");
console.log("--- Paste into Agent ---");
console.log(brief.cursorPrompt ?? brief.jobs?.[0]?.suggestedCanvaPrompt ?? "");
console.log("");
console.log("--- mcpToolArgs (JSON) ---");
console.log(JSON.stringify(brief.mcpToolArgs ?? {}, null, 2));
console.log("");
console.log("--- Checklist ---");
for (const step of brief.mcpChecklist ?? []) {
  console.log(`- [ ] ${step}`);
}
console.log("");
console.log(`Brief: ${abs}`);
console.log(
  "After export: download PNG immediately (signed URLs expire), save under the job folder, then publish via Taplio / LinkedIn local / download package.",
);
