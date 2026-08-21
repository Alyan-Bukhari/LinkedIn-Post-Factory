/**
 * Ayrshare REST client — AI post generation + LinkedIn publish + media upload.
 *
 * Docs:
 * - Generate: POST https://api.ayrshare.com/api/generate/post
 * - Publish:  POST https://api.ayrshare.com/api/post
 * - Media:    POST https://api.ayrshare.com/api/media/upload
 * - MCP:      https://api.ayrshare.com/mcp
 *
 * DRY_RUN / missing API key → structured mocks (no network).
 *
 * Free/Basic plans prepend “[Sent with Free Plan]” to posts — paid plans remove it.
 */

import { readFile } from "node:fs/promises";
import path from "node:path";
import { getAyrshareConfig, type AyrshareConfig } from "../../config.js";
import {
  detectFreePlanWatermark,
  FREE_PLAN_WARNING,
} from "../../lib/publishCaption.js";

const AYRSHARE_API = "https://api.ayrshare.com/api";

export interface AyrshareGenerateParams {
  /** Prompt / description of the post to generate. */
  text: string;
  hashtags?: boolean;
  emojis?: boolean;
  twitter?: boolean;
}

export interface AyrshareGenerateResult {
  status: string;
  post: string;
  usage?: number;
  totalMonthlyUsage?: number;
  mediaUrls?: string[];
  mock?: boolean;
  raw?: Record<string, unknown>;
}

export interface AyrsharePublishParams {
  post: string;
  platforms?: string[];
  mediaUrls?: string[];
  /** ISO schedule time; omit to post immediately. */
  scheduleDate?: string;
  firstComment?: string;
}

export interface AyrsharePublishResult {
  ok: boolean;
  dryRun: boolean;
  status?: string;
  id?: string | null;
  postIds?: Array<{
    status?: string;
    id?: string;
    postUrl?: string;
    platform?: string;
    owner?: string;
  }>;
  linkedin_post_id: string | null;
  linkedin_post_url: string | null;
  mock?: boolean;
  error?: string;
  requestPayload?: Record<string, unknown>;
  raw?: Record<string, unknown>;
  /** Free/Basic plan branding detected or assumed — do not fail publish. */
  freePlanWatermark?: boolean;
  warnings?: string[];
}

export interface AyrshareUploadResult {
  ok: boolean;
  dryRun: boolean;
  url?: string;
  id?: string;
  fileName?: string;
  mock?: boolean;
  error?: string;
  localPath: string;
  /** HTTP status from `/api/media/upload` when the request reached Ayrshare. */
  statusCode?: number;
  /** True when Free/Basic plan blocked media gallery upload (Premium/Business required). */
  premiumRequired?: boolean;
}

/** Detect Ayrshare `/api/media/upload` Free-plan gate (HTTP 403 Premium/Business). */
export function isAyrshareMediaUploadPremiumRequired(
  message: string,
  statusCode?: number,
): boolean {
  if (statusCode === 403 && /premium|business\s*plan/i.test(message)) {
    return true;
  }
  return (
    /premium\s+or\s+business/i.test(message) ||
    (/premium|business\s*plan/i.test(message) &&
      /required|media\s*upload|\/api\/media\/upload/i.test(message))
  );
}

export class AyrshareClientError extends Error {
  constructor(
    message: string,
    readonly statusCode?: number,
    readonly body?: unknown,
    readonly code?: string,
  ) {
    super(message);
    this.name = "AyrshareClientError";
  }
}

/** Ayrshare AI generate (`/api/generate/post`) requires Max Pack; posting often does not. */
export const MAX_PACK_REQUIRED_CODE = "max_pack_required";

export const MAX_PACK_FALLBACK_HINT =
  "Ayrshare AI generate needs Max Pack. Post Factory can continue with local specialist copy and still publish via Ayrshare (Hybrid / Local + Ayrshare publish). Max Pack is not required for LinkedIn posting alone.";

export function isMaxPackRequiredMessage(message: string): boolean {
  return /max\s*pack/i.test(message);
}

export function isMaxPackRequiredError(err: unknown): boolean {
  if (err instanceof AyrshareClientError) {
    if (err.code === MAX_PACK_REQUIRED_CODE) return true;
    if (isMaxPackRequiredMessage(err.message)) return true;
    if (err.body && typeof err.body === "object") {
      const body = err.body as Record<string, unknown>;
      if (isMaxPackRequiredMessage(String(body.message ?? ""))) return true;
    }
    return false;
  }
  if (err instanceof Error) {
    return isMaxPackRequiredMessage(err.message);
  }
  return false;
}

function headers(cfg: AyrshareConfig): Record<string, string> {
  const h: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: "application/json",
  };
  // Official Ayrshare auth (2025/2026): Authorization Bearer only — NOT x-api-key.
  if (cfg.apiKey) {
    h.Authorization = `Bearer ${cfg.apiKey}`;
  }
  if (cfg.profileKey) {
    h["Profile-Key"] = cfg.profileKey;
  }
  return h;
}

function formatAyrshareError(
  json: Record<string, unknown>,
  status: number,
  fallback: string,
): string {
  const code = typeof json.code === "number" ? json.code : undefined;
  const message = String(json.message ?? fallback);
  if (isMaxPackRequiredMessage(message)) {
    return (
      `${message}${status ? ` (HTTP ${status})` : ""}. ${MAX_PACK_FALLBACK_HINT}`
    );
  }
  // Code 102 = missing/invalid Authorization Bearer (often confused with x-api-key).
  if (code === 102 || /api key not valid|authorization/i.test(message)) {
    return (
      `${message} — Use Authorization: Bearer <Primary API Key> ` +
      `(not x-api-key). Get the Primary key at https://app.ayrshare.com → API Key. ` +
      `Business sub-profiles need a separate Profile-Key header.`
    );
  }
  return status ? `${message} (HTTP ${status})` : message;
}

function normalizeGeneratedPost(post: unknown): string {
  if (typeof post === "string") return post.trim();
  if (Array.isArray(post)) {
    return post
      .map((p) => (typeof p === "string" ? p : String(p)))
      .join("\n\n")
      .trim();
  }
  return String(post ?? "").trim();
}

function extractPromptField(text: string, label: string): string | undefined {
  const re = new RegExp(`^${label}:\\s*(.+)$`, "im");
  const m = text.match(re);
  return m?.[1]?.trim().slice(0, 160);
}

function mockGenerate(params: AyrshareGenerateParams): AyrshareGenerateResult {
  const topic =
    extractPromptField(params.text, "Topic") ||
    "Shipping without the agency bench myth";
  const audience =
    extractPromptField(params.text, "Audience") || "Founders and ops leads";
  const proof =
    extractPromptField(params.text, "Proof metric \\(use carefully, no fabrication\\)") ||
    extractPromptField(params.text, "Proof metric") ||
    "weeks, not quarters";
  const offer =
    extractPromptField(params.text, "Offer") || "Ask for a 24h plan + rough quote";
  const hashtags =
    params.hashtags !== false
      ? "\n\n#ProductStudio #Shopify #BuildInPublic #DigitalProduct"
      : "";
  const post = [
    "Stop buying theatre. Ship the operating system.",
    "",
    `The myth: ${topic}.`,
    "",
    `For ${audience}, the better question is delivery tempo (${proof}) — not how many juniors sit in a bench chart.`,
    "",
    "Beta Works builds revenue software quietly fast: outcomes over decks, British understatement, no invented metrics.",
    "",
    `${offer}. Reply 'plan' if you want the next step.`,
    hashtags,
  ].join("\n");

  return {
    status: "success",
    post,
    usage: 0,
    totalMonthlyUsage: 0,
    mock: true,
  };
}

function mockPublish(params: AyrsharePublishParams): AyrsharePublishResult {
  const fakeId = `urn:li:share:dryrun${Date.now()}`;
  const fakeUrl = `https://www.linkedin.com/feed/update/${fakeId}`;
  const payload = {
    post: params.post,
    platforms: params.platforms ?? ["linkedin"],
    mediaUrls: params.mediaUrls ?? [],
    scheduleDate: params.scheduleDate,
  };
  const cfg = getAyrshareConfig();
  const reason = !cfg.apiKey
    ? "AYRSHARE_API_KEY missing"
    : "AYRSHARE_DRY_RUN/DRY_RUN enabled";
  console.error(
    `[Ayrshare] MOCK publish (${reason}) — platforms=${JSON.stringify(payload.platforms)} — no live LinkedIn post.`,
  );
  return {
    ok: true,
    dryRun: true,
    status: "success",
    id: `ayrshare-mock-${Date.now()}`,
    postIds: [
      {
        status: "success",
        id: fakeId,
        postUrl: fakeUrl,
        platform: "linkedin",
      },
    ],
    linkedin_post_id: fakeId,
    linkedin_post_url: fakeUrl,
    mock: true,
    error: undefined,
    requestPayload: payload,
  };
}

async function parseJson(res: Response): Promise<Record<string, unknown>> {
  const text = await res.text();
  if (!text) return {};
  try {
    return JSON.parse(text) as Record<string, unknown>;
  } catch {
    return { rawText: text };
  }
}

/**
 * Generate LinkedIn-ready post copy via Ayrshare AI.
 */
export async function ayrshareGeneratePost(
  params: AyrshareGenerateParams,
  overrides?: Partial<AyrshareConfig>,
): Promise<AyrshareGenerateResult> {
  const cfg = getAyrshareConfig(overrides);

  // Test hook: simulate Max Pack 401 without hitting Ayrshare (smoke / CI).
  if (process.env.AYRSHARE_FORCE_MAX_PACK === "1") {
    throw new AyrshareClientError(
      formatAyrshareError(
        {
          status: "error",
          message:
            "Max Pack is required. Please go to your Account page in the Ayrshare Dashboard to activate the Max Pack.",
        },
        401,
        "Max Pack is required",
      ),
      401,
      { status: "error", message: "Max Pack is required" },
      MAX_PACK_REQUIRED_CODE,
    );
  }

  if (cfg.dryRun || !cfg.apiKey) {
    return mockGenerate(params);
  }

  // Docs use both `text` and legacy `post` — send `text` (canonical) + `post` for compatibility.
  const body = {
    text: params.text,
    post: params.text,
    hashtags: params.hashtags ?? true,
    emojis: params.emojis ?? false,
    twitter: params.twitter ?? false,
  };

  const res = await fetch(`${AYRSHARE_API}/generate/post`, {
    method: "POST",
    headers: headers(cfg),
    body: JSON.stringify(body),
  });

  const json = await parseJson(res);
  if (!res.ok || json.status === "error") {
    const message = formatAyrshareError(
      json,
      res.status,
      `Ayrshare generate failed (${res.status})`,
    );
    throw new AyrshareClientError(
      message,
      res.status,
      json,
      isMaxPackRequiredMessage(message) ? MAX_PACK_REQUIRED_CODE : undefined,
    );
  }

  const post = normalizeGeneratedPost(json.post);
  if (!post) {
    throw new AyrshareClientError(
      "Ayrshare generate returned empty post text",
      res.status,
      json,
    );
  }

  return {
    status: String(json.status ?? "success"),
    post,
    usage: typeof json.usage === "number" ? json.usage : undefined,
    totalMonthlyUsage:
      typeof json.totalMonthlyUsage === "number"
        ? json.totalMonthlyUsage
        : undefined,
    mediaUrls: Array.isArray(json.mediaUrls)
      ? (json.mediaUrls as string[])
      : undefined,
    mock: false,
    raw: json,
  };
}

/**
 * Upload a local image/video to Ayrshare media gallery.
 * Returns a public https URL for use in `/api/post` `mediaUrls`.
 * Docs: https://www.ayrshare.com/docs/apis/media/upload-media
 */
export async function ayrshareUploadMedia(
  params: {
    localPath: string;
    fileName?: string;
    description?: string;
  },
  overrides?: Partial<AyrshareConfig>,
): Promise<AyrshareUploadResult> {
  const cfg = getAyrshareConfig(overrides);
  const fileName =
    params.fileName || path.basename(params.localPath) || "image.png";

  if (cfg.dryRun || !cfg.apiKey) {
    const mockUrl = `https://images.ayrshare.com/mock/${encodeURIComponent(fileName)}`;
    console.error(
      `[Ayrshare] MOCK media upload (${!cfg.apiKey ? "no API key" : "dry-run"}) → ${mockUrl}`,
    );
    return {
      ok: true,
      dryRun: true,
      url: mockUrl,
      id: `mock-media-${Date.now()}`,
      fileName,
      mock: true,
      localPath: params.localPath,
    };
  }

  try {
    const bytes = await readFile(params.localPath);
    const ext = path.extname(fileName).toLowerCase();
    const mime =
      ext === ".jpg" || ext === ".jpeg"
        ? "image/jpeg"
        : ext === ".webp"
          ? "image/webp"
          : ext === ".gif"
            ? "image/gif"
            : "image/png";
    const dataUri = `data:${mime};base64,${bytes.toString("base64")}`;

    const res = await fetch(`${AYRSHARE_API}/media/upload`, {
      method: "POST",
      headers: headers(cfg),
      body: JSON.stringify({
        file: dataUri,
        fileName,
        description: params.description ?? "LinkedIn Post Factory asset",
      }),
    });

    const json = await parseJson(res);
    if (!res.ok || json.status === "error") {
      const error = formatAyrshareError(
        json,
        res.status,
        `Ayrshare media upload failed (${res.status})`,
      );
      return {
        ok: false,
        dryRun: false,
        localPath: params.localPath,
        fileName,
        error,
        statusCode: res.status,
        premiumRequired: isAyrshareMediaUploadPremiumRequired(error, res.status),
      };
    }

    const url =
      (typeof json.url === "string" && json.url) ||
      (typeof json.mediaUrl === "string" && json.mediaUrl) ||
      undefined;
    if (!url) {
      return {
        ok: false,
        dryRun: false,
        localPath: params.localPath,
        fileName,
        error: "Ayrshare media upload returned no url",
      };
    }

    return {
      ok: true,
      dryRun: false,
      url,
      id: typeof json.id === "string" ? json.id : undefined,
      fileName:
        typeof json.fileName === "string" ? json.fileName : fileName,
      localPath: params.localPath,
    };
  } catch (err) {
    return {
      ok: false,
      dryRun: false,
      localPath: params.localPath,
      fileName,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

/**
 * Publish a post to LinkedIn (and optionally other platforms) via Ayrshare.
 */
export async function ayrsharePublishPost(
  params: AyrsharePublishParams,
  overrides?: Partial<AyrshareConfig>,
): Promise<AyrsharePublishResult> {
  const cfg = getAyrshareConfig(overrides);

  if (cfg.dryRun || !cfg.apiKey) {
    if (!params.mediaUrls?.length) {
      return {
        ok: false,
        dryRun: true,
        status: "error",
        id: null,
        linkedin_post_id: null,
        linkedin_post_url: null,
        mock: true,
        error:
          "REFUSING Ayrshare publish (dry-run assert): mediaUrls required — text-only posts are blocked.",
        requestPayload: {
          post: params.post,
          platforms: params.platforms ?? ["linkedin"],
          mediaUrls: [],
        },
      };
    }
    return mockPublish(params);
  }

  const platforms = params.platforms?.length ? params.platforms : ["linkedin"];
  if (!params.mediaUrls?.length) {
    return {
      ok: false,
      dryRun: false,
      status: "error",
      id: null,
      linkedin_post_id: null,
      linkedin_post_url: null,
      error:
        "REFUSING live Ayrshare /api/post: mediaUrls empty — text-only LinkedIn posts are blocked.",
      requestPayload: {
        post: params.post,
        platforms,
        mediaUrls: [],
      },
    };
  }
  const body: Record<string, unknown> = {
    post: params.post,
    platforms,
    mediaUrls: params.mediaUrls,
  };
  if (params.scheduleDate) {
    body.scheduleDate = params.scheduleDate;
  }
  // Ayrshare first-comment support varies by plan; include when present.
  if (params.firstComment?.trim()) {
    body.firstComment = { linkedin: params.firstComment.trim() };
  }

  const res = await fetch(`${AYRSHARE_API}/post`, {
    method: "POST",
    headers: headers(cfg),
    body: JSON.stringify(body),
  });

  const json = await parseJson(res);
  if (!res.ok || json.status === "error") {
    return {
      ok: false,
      dryRun: false,
      status: String(json.status ?? "error"),
      id: null,
      linkedin_post_id: null,
      linkedin_post_url: null,
      error: formatAyrshareError(
        json,
        res.status,
        `Ayrshare publish failed (${res.status})`,
      ),
      requestPayload: body,
      raw: json,
    };
  }

  const postIds = Array.isArray(json.postIds)
    ? (json.postIds as AyrsharePublishResult["postIds"])
    : [];
  const linkedin =
    postIds?.find((p) => p.platform === "linkedin") ?? postIds?.[0];

  const postedText =
    (typeof json.post === "string" && json.post) ||
    params.post ||
    "";
  const freePlanWatermark = detectFreePlanWatermark(postedText);
  const warnings: string[] = [];
  // Always surface Free-plan branding risk for live Ayrshare posts (non-fatal).
  warnings.push(FREE_PLAN_WARNING);
  if (freePlanWatermark) {
    warnings.unshift(
      "Detected “[Sent with Free Plan]” in the Ayrshare post body — upgrade to a paid plan to remove it.",
    );
  }

  return {
    ok: true,
    dryRun: false,
    status: String(json.status ?? "success"),
    id: typeof json.id === "string" ? json.id : null,
    postIds,
    linkedin_post_id: linkedin?.id ?? null,
    linkedin_post_url: linkedin?.postUrl ?? null,
    mock: false,
    requestPayload: body,
    raw: json,
    freePlanWatermark,
    warnings,
  };
}

export function isAyrshareConfigured(overrides?: Partial<AyrshareConfig>): boolean {
  const cfg = getAyrshareConfig(overrides);
  return Boolean(cfg.apiKey) || cfg.dryRun;
}
