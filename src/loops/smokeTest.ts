#!/usr/bin/env node
/**
 * DRY_RUN smoke: run generatePost for every registered specialist,
 * write output/smoke-results.json, exit non-zero on any failure.
 */
import fs from "node:fs/promises";
import path from "node:path";
import { generatePost } from "../api/generate.js";
import { describeRegistry, listPostTypes } from "../agents/registry.js";
import { PROJECT_ROOT } from "../config.js";
import type { PostType } from "../types.js";

const TOPICS: Record<PostType, string> = {
  myth_bust_static: "You need a big agency bench to ship production software",
  metric_case_static: "Shopify rebuild for a DTC brand with approved outcomes",
  process_ladder_static: "Discover Design Build Launch in weeks not quarters",
  opinion_hot_take_static: "Agencies sell decks. Product studios ship revenue.",
  before_after_static: "From spreadsheet ops chaos to a wired handoff system",
  field_guide_static: "When to go headless on Shopify versus stay on theme",
  carousel_static: "A five-slide field guide to killing agency theater",
  soft_cta_authority_static: "24h plan and rough quote for founders who want clarity",
};

interface SmokeRow {
  postType: PostType;
  ok: boolean;
  dryRun: boolean;
  loopsRun: number;
  criticAverage: number;
  criticPassed: boolean;
  briefLoaded: boolean;
  patternsLoaded: boolean;
  patternIdsMapped: string[];
  hookPreview: string;
  error?: string;
}

async function main(): Promise<void> {
  const types = listPostTypes();
  const registry = describeRegistry();
  const rows: SmokeRow[] = [];
  let failures = 0;

  console.log(`[smoke] DRY_RUN generation for ${types.length} specialists…`);

  for (const postType of types) {
    const topic = TOPICS[postType] ?? `Beta Works static: ${postType}`;
    process.stdout.write(`  → ${postType} … `);
    try {
      const result = await generatePost({
        postType,
        topic,
        inputs: { lane: "web" },
        dryRun: true,
      });

      const row: SmokeRow = {
        postType,
        ok: result.ok,
        dryRun: result.dryRun,
        loopsRun: result.loopsRun,
        criticAverage: result.criticFinal.averageScore,
        criticPassed: result.criticFinal.passed,
        briefLoaded: result.meta.briefLoaded,
        patternsLoaded: result.meta.patternsLoaded,
        patternIdsMapped: result.meta.patternIdsMapped,
        hookPreview: result.package.hook.slice(0, 120),
      };

      if (!result.dryRun) {
        row.ok = false;
        row.error = "Expected dryRun=true";
      }
      if (!result.package?.caption || !result.package?.hook) {
        row.ok = false;
        row.error = (row.error ? `${row.error}; ` : "") + "Missing hook/caption";
      }
      if (
        !result.generated_fields?.topic ||
        !result.generated_fields?.offer ||
        !result.generated_fields?.audience ||
        !result.generated_fields?.proof_metric ||
        !result.generated_fields?.cta_preference
      ) {
        row.ok = false;
        row.error =
          (row.error ? `${row.error}; ` : "") + "Missing generated_fields";
      }
      if (result.loopsRun < 2) {
        row.ok = false;
        row.error =
          (row.error ? `${row.error}; ` : "") +
          `loopsRun=${result.loopsRun} (need ≥2)`;
      }

      rows.push(row);
      if (!row.ok) {
        failures += 1;
        console.log(`FAIL (${row.error ?? "ok=false"})`);
      } else {
        console.log(
          `ok loops=${row.loopsRun} critic=${row.criticAverage} brief=${row.briefLoaded} patterns=${row.patternsLoaded}`,
        );
      }
    } catch (err) {
      failures += 1;
      const message = err instanceof Error ? err.message : String(err);
      rows.push({
        postType,
        ok: false,
        dryRun: true,
        loopsRun: 0,
        criticAverage: 0,
        criticPassed: false,
        briefLoaded: false,
        patternsLoaded: false,
        patternIdsMapped: [],
        hookPreview: "",
        error: message,
      });
      console.log(`FAIL (${message})`);
    }
  }

  const outDir = path.join(PROJECT_ROOT, "output");
  await fs.mkdir(outDir, { recursive: true });
  const outPath = path.join(outDir, "smoke-results.json");
  const payload = {
    generatedAt: new Date().toISOString(),
    mode: "DRY_RUN",
    passed: failures === 0,
    failureCount: failures,
    agents: registry,
    results: rows,
  };
  await fs.writeFile(outPath, JSON.stringify(payload, null, 2), "utf8");
  console.log(`[smoke] Wrote ${outPath}`);
  console.log(
    failures === 0
      ? `[smoke] PASS — ${rows.length}/${rows.length} agents`
      : `[smoke] FAIL — ${failures} agent(s) failed`,
  );

  if (failures > 0) process.exitCode = 1;
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
