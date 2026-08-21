import { z } from "zod";

/**
 * Cursor / field generators sometimes return string fields as objects
 * (e.g. `{ text, style }` for cta_preference). Coerce those to a plain string
 * before Zod validation.
 */
export function toStringField(value: unknown): string | null | undefined {
  if (value === undefined || value === null) return value;
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  if (Array.isArray(value)) {
    const parts = value
      .map((item) => toStringField(item))
      .filter((item): item is string => typeof item === "string" && item.trim().length > 0);
    if (parts.length) return parts.join(", ");
    try {
      return JSON.stringify(value);
    } catch {
      return String(value);
    }
  }
  if (typeof value === "object") {
    const obj = value as Record<string, unknown>;
    for (const key of ["text", "cta", "value", "preference"] as const) {
      const picked = obj[key];
      if (typeof picked === "string" && picked.trim()) return picked;
      if (picked != null && typeof picked !== "object") {
        const asStr = String(picked).trim();
        if (asStr) return asStr;
      }
    }
    try {
      return JSON.stringify(value);
    } catch {
      return String(value);
    }
  }
  return String(value);
}

/** Zod string that accepts object-shaped LLM values via preprocess. */
export function stringField(min = 1): z.ZodType<string> {
  return z.preprocess(
    (val) => toStringField(val),
    z.string().min(min),
  ) as z.ZodType<string>;
}

/** Optional Zod string with the same object→string coercion. */
export function optionalStringField(): z.ZodType<string | undefined> {
  return z.preprocess((val) => {
    if (val === undefined || val === null) return undefined;
    return toStringField(val);
  }, z.string().optional()) as z.ZodType<string | undefined>;
}

/** Keys Cursor often returns as `{ text, … }` instead of a plain string. */
export const CRAFT_STRING_FIELD_KEYS = [
  "topic",
  "offer",
  "audience",
  "proof_metric",
  "proofMetric",
  "cta_preference",
  "ctaPreference",
  "rationale",
  "notes",
  "lane",
  "beforeState",
  "afterState",
  "extraContext",
  "clientOrProject",
  "seedTopic",
] as const;

function coerceKnownStringKeys(
  input: Record<string, unknown>,
): Record<string, unknown> {
  const out: Record<string, unknown> = { ...input };
  for (const key of CRAFT_STRING_FIELD_KEYS) {
    if (key in out) {
      out[key] = toStringField(out[key]);
    }
  }
  return out;
}

/**
 * Normalize craft / field-generator shaped JSON from Cursor before Zod parse.
 * Walks top-level plus common nested envelopes.
 */
export function normalizeCraftStringFields(parsed: unknown): unknown {
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return parsed;
  }

  let out = coerceKnownStringKeys(parsed as Record<string, unknown>);

  for (const nestKey of [
    "generated_fields",
    "inputs",
    "draft",
    "fields",
  ] as const) {
    const nested = out[nestKey];
    if (nested && typeof nested === "object" && !Array.isArray(nested)) {
      out = {
        ...out,
        [nestKey]: coerceKnownStringKeys(nested as Record<string, unknown>),
      };
    }
  }

  return out;
}
