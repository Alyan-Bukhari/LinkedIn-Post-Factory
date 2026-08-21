#!/usr/bin/env npx tsx
/**
 * Run Canva MCP design → PNG for a Factory image job.
 *
 * Prefer Express/orchestrator calling CanvaMcpClient directly. Use this when:
 * - Node mcp-remote OAuth needs a one-shot browser login, or
 * - Cursor Agent should execute the Canva tools in chat and then refresh files.
 *
 * Usage:
 *   npx tsx scripts/run-canva-mcp-job.mts <jobId>
 *   npx tsx scripts/run-canva-mcp-job.mts output/images/<jobId>/canva-design-brief.json
 *   npx tsx scripts/run-canva-mcp-job.mts --query "..." --out output/images/manual
 *
 * Auth: mcp-remote tokens live in ~/.mcp-auth/mcp-remote-*
 * If OAuth fails, open Cursor Settings → MCP → Canva, authenticate, retry.
 */

import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runCanvaMcpDesignJob } from "../src/agents/images/canvaMcpClient.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

function usage(): never {
  console.error(`Usage:
  npx tsx scripts/run-canva-mcp-job.mts <jobId|brief.json>
  npx tsx scripts/run-canva-mcp-job.mts --query "..." --out output/images/<dir>`);
  process.exit(1);
}

const argv = process.argv.slice(2);
if (!argv.length) usage();

let query = "";
let designType = "instagram_post";
let outputDir = "";
let userIntent = "Generate LinkedIn creative for Beta Works Post Factory";
let width = 1080;
let height = 1350;

if (argv[0] === "--query") {
  query = argv[1] ?? "";
  for (let i = 2; i < argv.length; i++) {
    if (argv[i] === "--out") outputDir = path.resolve(argv[++i] ?? "");
    else if (argv[i] === "--design-type") designType = argv[++i] ?? designType;
  }
  if (!query || !outputDir) usage();
} else {
  const input = argv[0]!;
  const briefPath =
    input.endsWith(".json") || input.includes("/") || input.includes("\\")
      ? path.resolve(input)
      : path.join(ROOT, "output", "images", input, "canva-design-brief.json");

  if (!existsSync(briefPath)) {
    console.error(`Brief not found: ${briefPath}`);
    process.exit(1);
  }

  const brief = JSON.parse(await readFile(briefPath, "utf8")) as {
    mcpToolArgs?: {
      "generate-design"?: {
        query?: string;
        design_type?: string;
        user_intent?: string;
      };
      "export-design"?: {
        format?: { width?: number; height?: number };
      };
    };
    jobs?: Array<{ canvaPrompt?: string; suggestedCanvaPrompt?: string }>;
  };

  const gen = brief.mcpToolArgs?.["generate-design"];
  query =
    gen?.query ||
    brief.jobs?.[0]?.canvaPrompt ||
    brief.jobs?.[0]?.suggestedCanvaPrompt ||
    "";
  designType = gen?.design_type || designType;
  userIntent = gen?.user_intent || userIntent;
  width = brief.mcpToolArgs?.["export-design"]?.format?.width ?? width;
  height = brief.mcpToolArgs?.["export-design"]?.format?.height ?? height;
  outputDir = path.dirname(briefPath);

  if (!query) {
    console.error("No Canva query/canvaPrompt found in brief.");
    process.exit(1);
  }
}

await mkdir(outputDir, { recursive: true });
console.log(`[canva-mcp] design_type=${designType}`);
console.log(`[canva-mcp] out=${outputDir}`);
console.log(`[canva-mcp] query (first 200): ${query.slice(0, 200)}`);

const result = await runCanvaMcpDesignJob({
  query,
  design_type: designType,
  outputDir,
  user_intent: userIntent,
  filePrefix: "01",
  width,
  height,
});

const resultPath = path.join(outputDir, "canva-mcp-result.json");
await writeFile(
  resultPath,
  JSON.stringify(
    {
      ...result,
      // Do not persist short-lived signed export URLs in git-facing docs;
      // keep them only in this local result file for debugging.
    },
    null,
    2,
  ),
  "utf8",
);

if (!result.ok) {
  console.error(`[canva-mcp] FAILED: ${result.error}`);
  for (const n of result.notes) console.error(`  - ${n}`);
  console.error(
    "If OAuth blocked Node: authenticate Canva in Cursor Settings → MCP, or ask Cursor Agent to run generate-design for this brief.",
  );
  process.exit(2);
}

console.log(`[canva-mcp] OK design_id=${result.design_id}`);
console.log(`[canva-mcp] PNGs:`);
for (const p of result.png_paths) console.log(`  ${p}`);
console.log(`[canva-mcp] result → ${resultPath}`);
