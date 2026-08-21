import type {
  FullHealthReport,
  GenerateApiError,
  GenerateInputs,
  GenerateResult,
  GeneratedFields,
  GeneratorEngine,
  PostType,
  PostTypeOption,
  PublishVia,
  ScoutRecommendResult,
} from "./types";
import { DEFAULT_POST_TYPES, expectedImageCountFor } from "./types";

export class GenerateRequestError extends Error {
  readonly code?: string;
  readonly suggestedAction?: GenerateApiError["suggestedAction"];
  readonly detail?: string;

  constructor(payload: GenerateApiError, fallbackStatus: number) {
    super(
      payload.message ||
        payload.error ||
        `Generate failed (${fallbackStatus})`,
    );
    this.name = "GenerateRequestError";
    this.code = payload.code || payload.error;
    this.suggestedAction = payload.suggestedAction;
    this.detail = payload.detail;
  }
}

export function isMaxPackGenerateError(err: unknown): boolean {
  if (err instanceof GenerateRequestError) {
    return (
      err.code === "max_pack_required" ||
      /max\s*pack/i.test(err.message) ||
      /max\s*pack/i.test(err.detail ?? "")
    );
  }
  if (err instanceof Error) {
    return /max\s*pack/i.test(err.message);
  }
  return false;
}

export async function fetchPostTypes(): Promise<PostTypeOption[]> {
  try {
    const res = await fetch("/api/post-types");
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as
      | { postTypes?: PostTypeOption[] }
      | PostTypeOption[];
    const list = Array.isArray(data) ? data : data.postTypes ?? [];
    if (!list.length) return DEFAULT_POST_TYPES;
    return list.map((item) => ({
      id: item.id,
      label: item.label,
      description: item.description,
      mapped_pattern_ids: item.mapped_pattern_ids,
      required_inputs: item.required_inputs,
      output_focus: item.output_focus,
      agent:
        item.agent ??
        DEFAULT_POST_TYPES.find((d) => d.id === item.id)?.agent,
      expectedImageCount:
        item.expectedImageCount ?? expectedImageCountFor(item.id),
    }));
  } catch {
    return DEFAULT_POST_TYPES;
  }
}

export async function generateFields(payload: {
  postType: PostType;
  seedTopic?: string;
  topic?: string;
  dryRun?: boolean;
}): Promise<GeneratedFields> {
  const res = await fetch("/api/generate-fields", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  const body = (await res.json().catch(() => ({}))) as {
    generated_fields?: GeneratedFields;
    topic?: string;
    offer?: string;
    audience?: string;
    proof_metric?: string;
    cta_preference?: string;
    source?: GeneratedFields["source"];
    rationale?: string;
    error?: string;
    message?: string;
  };

  if (!res.ok) {
    throw new Error(
      body.message || body.error || `Generate fields failed (${res.status})`,
    );
  }

  const fields = body.generated_fields ?? {
    topic: body.topic!,
    offer: body.offer!,
    audience: body.audience!,
    proof_metric: body.proof_metric!,
    cta_preference: body.cta_preference!,
    source: body.source ?? "ai",
    rationale: body.rationale,
  };

  if (!fields.topic || !fields.offer) {
    throw new Error("Field generator returned incomplete fields");
  }

  return fields;
}

export async function fetchFullHealth(opts?: {
  live?: boolean;
}): Promise<FullHealthReport> {
  const live = opts?.live === false ? "0" : "1";
  const res = await fetch(`/api/health/full?live=${live}`);
  const body = (await res.json().catch(() => ({}))) as FullHealthReport;
  if (!res.ok) {
    return {
      ok: false,
      overall: "FAIL",
      pill: body.pill || "Fix local API",
      connectors: body.connectors,
      error: body.error,
      message: body.message || `Health check failed (${res.status})`,
    };
  }
  return body;
}

export async function recommendScout(payload?: {
  refresh?: boolean;
  count?: number;
}): Promise<ScoutRecommendResult> {
  const res = await fetch("/api/scout/recommend", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload ?? {}),
  });
  const body = (await res.json().catch(() => ({}))) as ScoutRecommendResult;
  if (!res.ok) {
    throw new Error(
      body.message || body.error || `Scout recommend failed (${res.status})`,
    );
  }
  return body;
}

export async function generatePost(payload: {
  postType: PostType;
  topic?: string;
  inputs?: GenerateInputs;
  dryRun?: boolean;
  generateImages?: boolean;
  publish?: boolean;
  generatorEngine?: GeneratorEngine;
  publishVia?: PublishVia;
  fieldsLocked?: boolean;
  lockedSource?: "ai" | "user" | "mixed";
}): Promise<GenerateResult> {
  const res = await fetch("/api/generate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  const body = (await res.json().catch(() => ({}))) as GenerateResult &
    GenerateApiError;

  if (!res.ok) {
    throw new GenerateRequestError(body, res.status);
  }

  return body;
}
