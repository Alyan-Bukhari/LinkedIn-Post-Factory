import { generateObject } from "ai";
import { createOpenAI } from "@ai-sdk/openai";
import { createAnthropic } from "@ai-sdk/anthropic";
import { Agent, CursorAgentError } from "@cursor/sdk";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { ZodType } from "zod";
import { getConfig, hasCursorAuth, type AppConfig } from "./config.js";
import { normalizeCraftStringFields } from "./lib/coerceStringField.js";
import {
  coerceLinkedInPackagePartial,
  hydrateLinkedInPackage,
  looksLikeLinkedInPackage,
  type HydratePackageContext,
} from "./lib/hydrateLinkedInPackage.js";

export function getModel(cfg: AppConfig = getConfig()) {
  if (cfg.provider === "cursor") {
    return {
      model: null as null,
      label: cfg.cursorModel,
      provider: "cursor" as const,
    };
  }
  if (cfg.provider === "openai" && cfg.openaiApiKey) {
    const openai = createOpenAI({ apiKey: cfg.openaiApiKey });
    return {
      model: openai(cfg.openaiModel),
      label: cfg.openaiModel,
      provider: "openai" as const,
    };
  }
  if (cfg.provider === "anthropic" && cfg.anthropicApiKey) {
    const anthropic = createAnthropic({ apiKey: cfg.anthropicApiKey });
    return {
      model: anthropic(cfg.anthropicModel),
      label: cfg.anthropicModel,
      provider: "anthropic" as const,
    };
  }
  return null;
}

/** Pull a JSON object out of raw model text (plain or fenced). */
export function extractJsonObject(text: string): unknown {
  const trimmed = text.trim();
  if (!trimmed) {
    throw new Error("Cursor agent returned empty text");
  }

  const fence = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = (fence ? fence[1] : trimmed).trim();

  try {
    return JSON.parse(candidate);
  } catch {
    const start = candidate.indexOf("{");
    const end = candidate.lastIndexOf("}");
    if (start >= 0 && end > start) {
      return JSON.parse(candidate.slice(start, end + 1));
    }
    throw new Error(
      `Cursor agent did not return parseable JSON (first 200 chars): ${candidate.slice(0, 200)}`,
    );
  }
}

function schemaHint(schema: ZodType<unknown>, simplifyPackage: boolean): string {
  // Zod v3: describe shape when available; otherwise ask for a JSON object.
  const def = (schema as { description?: string }).description;
  const craftHint =
    "Craft fields (topic, offer, audience, proof_metric, cta_preference, rationale, notes) MUST be plain JSON strings — never objects like { text, style }.";
  const packageHint = simplifyPackage
    ? [
        "For LinkedIn post packages, return ONLY these core fields:",
        '{ "hook": string, "caption": string, "firstComment": string, "hashtags": string[], "cta": string, "visualHeadline": string }',
        "cta MUST be a plain string (not an object). Do NOT invent topic, patternIdsUsed, media, visualBrief, publishDetails, minuteDetails, brandVoiceNotes, originalityNotes, or qualityChecklist — the host fills those.",
      ].join("\n")
    : "";
  if (def) return `Schema notes: ${def}\n${craftHint}\n${packageHint}`.trim();
  return `Match the field names and types implied by the task. Prefer strings, numbers, booleans, and nested objects/arrays as appropriate.\n${craftHint}\n${packageHint}`.trim();
}

function prepareParsedObject(
  parsed: unknown,
  opts: {
    beforeParse?: (raw: unknown) => unknown;
    packageHydrate?: HydratePackageContext;
  },
): unknown {
  const normalized = normalizeCraftStringFields(parsed);
  const afterHook = opts.beforeParse
    ? opts.beforeParse(normalized)
    : normalized;

  if (opts.packageHydrate && looksLikeLinkedInPackage(afterHook)) {
    return hydrateLinkedInPackage(afterHook, opts.packageHydrate);
  }

  if (looksLikeLinkedInPackage(afterHook)) {
    return coerceLinkedInPackagePartial(afterHook);
  }

  return afterHook;
}

async function generateStructuredViaCursor<T>(opts: {
  schema: ZodType<T>;
  system: string;
  prompt: string;
  cfg: AppConfig;
  beforeParse?: (raw: unknown) => unknown;
  packageHydrate?: HydratePackageContext;
}): Promise<{ object: T; model?: string; provider: string }> {
  const modelId = opts.cfg.cursorModel || "composer-2.5";
  const apiKey = opts.cfg.cursorApiKey;
  if (!apiKey && !hasCursorAuth()) {
    throw new Error(
      "Cursor provider selected but no auth found. Create a User API key at https://cursor.com/dashboard/api and set CURSOR_API_KEY in linkedin-post-factory/.env (or run Cursor.auth.login() once). Restart npm run dev after saving.",
    );
  }
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "lpf-cursor-llm-"));
  const simplifyPackage = Boolean(opts.packageHydrate);

  const message = [
    opts.system,
    "",
    "You are being used as a structured JSON generator (not a coding agent).",
    "Do NOT use tools. Do NOT read, write, or edit files. Do NOT run shell commands.",
    "Reply with ONLY one valid JSON object that satisfies the request — no markdown, no prose before/after.",
    schemaHint(opts.schema, simplifyPackage),
    "",
    opts.prompt,
  ].join("\n");

  const runPrompt = async (sandboxEnabled: boolean) =>
    Agent.prompt(message, {
      ...(apiKey ? { apiKey } : {}),
      model: { id: modelId },
      local: {
        cwd,
        // Inline-only settings — do not load project/user MCP/hooks.
        settingSources: [],
        // Prefer sandbox when available; fall back if host lacks bubblewrap/helper.
        sandboxOptions: { enabled: sandboxEnabled },
      },
    });

  try {
    let result;
    try {
      result = await runPrompt(true);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (/sandbox/i.test(msg)) {
        console.warn(
          "[llm/cursor] Sandbox unavailable — retrying Cursor agent without sandbox (temp empty cwd; tools discouraged in prompt).",
        );
        result = await runPrompt(false);
      } else {
        throw err;
      }
    }

    if (result.status === "error") {
      const detail = result.error?.message ?? result.id;
      if (/api key|auth|unauthorized|401/i.test(detail)) {
        throw new Error(
          `Cursor auth failed (${detail}). Set a valid CURSOR_API_KEY from https://cursor.com/dashboard/api in linkedin-post-factory/.env, then restart npm run dev.`,
        );
      }
      throw new Error(`Cursor agent run failed: ${detail}`);
    }
    if (result.status === "cancelled") {
      throw new Error("Cursor agent run was cancelled");
    }

    const raw = result.result ?? "";
    const parsed = extractJsonObject(raw);
    // Cursor often wraps craft strings as objects; coerce + hydrate package gaps.
    const prepared = prepareParsedObject(parsed, {
      beforeParse: opts.beforeParse,
      packageHydrate: opts.packageHydrate,
    });
    const object = opts.schema.parse(prepared);
    return {
      object,
      model: result.model?.id ?? modelId,
      provider: "cursor",
    };
  } catch (err) {
    if (err instanceof CursorAgentError) {
      throw new Error(
        `Cursor SDK startup failed: ${err.message}` +
          (err.isRetryable ? " (retryable)" : "") +
          ". Set CURSOR_API_KEY from https://cursor.com/dashboard/api (or run Cursor.auth.login() once).",
      );
    }
    throw err;
  } finally {
    try {
      fs.rmSync(cwd, { recursive: true, force: true });
    } catch {
      // best-effort cleanup
    }
  }
}

export async function generateStructured<T>(opts: {
  schema: ZodType<T>;
  system: string;
  prompt: string;
  cfg?: AppConfig;
  /** Optional coerce/transform after JSON parse (Cursor) or before return (AI SDK). */
  beforeParse?: (raw: unknown) => unknown;
  /**
   * When set, Cursor is asked for a simpler craft core and the host hydrates
   * every required LinkedInStaticPostPackage field before schema.parse.
   */
  packageHydrate?: HydratePackageContext;
}): Promise<{ object: T; model?: string; provider: string }> {
  const cfg = opts.cfg ?? getConfig();
  const resolved = getModel(cfg);
  if (!resolved) {
    throw new Error(
      "No LLM provider configured. Set LLM_PROVIDER=cursor with CURSOR_API_KEY, or OPENAI_API_KEY / ANTHROPIC_API_KEY, or use DRY_RUN=1.",
    );
  }

  if (resolved.provider === "cursor") {
    return generateStructuredViaCursor({
      schema: opts.schema,
      system: opts.system,
      prompt: opts.prompt,
      cfg,
      beforeParse: opts.beforeParse,
      packageHydrate: opts.packageHydrate,
    });
  }

  const result = await generateObject({
    model: resolved.model,
    schema: opts.schema,
    system: opts.system,
    prompt: opts.prompt,
    temperature: 0.7,
  });

  let object: T = result.object;
  if (opts.beforeParse) {
    object = opts.schema.parse(opts.beforeParse(object));
  }
  if (opts.packageHydrate && looksLikeLinkedInPackage(object)) {
    object = hydrateLinkedInPackage(object, opts.packageHydrate) as T;
  }

  return {
    object,
    model: resolved.label,
    provider: resolved.provider,
  };
}
