import { config as loadEnv } from "dotenv";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const PROJECT_ROOT = path.resolve(__dirname, "..");

loadEnv({ path: path.join(PROJECT_ROOT, ".env") });

/** Drop empty secrets so SDKs (e.g. @cursor/sdk) don't treat `KEY=` as an invalid key. */
for (const key of [
  "CURSOR_API_KEY",
  "OPENAI_API_KEY",
  "ANTHROPIC_API_KEY",
  "AYRSHARE_API_KEY",
  "LINKEDIN_ACCESS_TOKEN",
]) {
  if (process.env[key] !== undefined && !process.env[key]!.trim()) {
    delete process.env[key];
  }
}

export type LlmProvider = "openai" | "anthropic" | "cursor" | "none";
export type ImageProvider = "openai" | "mock" | "canva";
/** Copy engine: local/Cursor specialists (default), legacy third_party, or hybrid. */
export type GeneratorEngine = "local" | "third_party" | "hybrid";
/**
 * Who posts to LinkedIn:
 * - ayrshare: Ayrshare /api/post → Page (publish-only; default when AYRSHARE_API_KEY set)
 * - taplio | linkedin_local | none (download package)
 * - auto: prefers Ayrshare when key set, else LinkedIn local / Taplio / download
 * - local is a legacy alias → linkedin_local
 */
export type PublishVia =
  | "taplio"
  | "linkedin_local"
  | "none"
  | "auto"
  | "local"
  | "ayrshare";

/** Resolved publish target after auto/legacy aliasing. */
export type ResolvedPublishVia =
  | "taplio"
  | "linkedin_local"
  | "none"
  | "ayrshare";

function parseBool(value: string | undefined, fallback = false): boolean {
  if (value === undefined) return fallback;
  return ["1", "true", "yes", "on"].includes(value.toLowerCase());
}

/**
 * Ayrshare `/api/generate/post` (Max Pack) is opt-in.
 * Default off — Hybrid/Third-party use Cursor/local craft for copy; Ayrshare for publish only.
 * Set `AYRSHARE_AI_GENERATE=1` to force Ayrshare AI generate (requires Max Pack).
 */
export function isAyrshareAiGenerateEnabled(): boolean {
  return parseBool(process.env.AYRSHARE_AI_GENERATE, false);
}

function parseNumber(value: string | undefined, fallback: number): number {
  if (!value) return fallback;
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

/** Trim + strip accidental wrapping quotes from .env secrets. */
function envSecret(value: string | undefined): string | undefined {
  if (value === undefined) return undefined;
  let v = value.trim();
  if (
    (v.startsWith('"') && v.endsWith('"')) ||
    (v.startsWith("'") && v.endsWith("'"))
  ) {
    v = v.slice(1, -1).trim();
  }
  return v || undefined;
}

/**
 * True when Cursor Agent SDK auth is available:
 * - `CURSOR_API_KEY` in env, or
 * - stored login from `Cursor.auth.login()` (`~/.cursor/sdk/auth.json`)
 */
export function hasCursorAuth(): boolean {
  if (envSecret(process.env.CURSOR_API_KEY)) return true;
  try {
    const authPath = path.join(os.homedir(), ".cursor", "sdk", "auth.json");
    if (!fs.existsSync(authPath)) return false;
    const raw = JSON.parse(fs.readFileSync(authPath, "utf8")) as {
      apiKey?: string;
      accessToken?: string;
    };
    return Boolean(envSecret(raw.apiKey) || envSecret(raw.accessToken));
  } catch {
    return false;
  }
}

/** OpenAI or Anthropic API keys present (not Cursor). */
export function hasOpenAiOrAnthropicKey(): boolean {
  return Boolean(
    envSecret(process.env.OPENAI_API_KEY) ||
      envSecret(process.env.ANTHROPIC_API_KEY),
  );
}

/**
 * Any craft-copy LLM credential: Cursor auth, OpenAI, or Anthropic.
 * Use this to unblock live publish (Cursor-generated copy counts as craft).
 */
export function hasCraftLlmCredentials(): boolean {
  return hasCursorAuth() || hasOpenAiOrAnthropicKey();
}

export interface AppConfig {
  dryRun: boolean;
  provider: LlmProvider;
  openaiApiKey?: string;
  anthropicApiKey?: string;
  /** User/service API key for `@cursor/sdk` (optional if stored login exists). */
  cursorApiKey?: string;
  openaiModel: string;
  anthropicModel: string;
  /** Cursor Agent model id (default composer-2.5). */
  cursorModel: string;
  /** openai (Images API) or mock placeholders. Forced to mock in DRY_RUN. */
  imageProvider: ImageProvider;
  /** `gpt-image-1` (preferred) or `dall-e-3`. */
  openaiImageModel: string;
  /** Default copy engine when request omits generatorEngine. */
  generatorEngine: GeneratorEngine;
  /** Default LinkedIn publish path when request omits publishVia. */
  publishVia: PublishVia;
  minLoops: number;
  maxLoops: number;
  passScore: number;
  dataDir: string;
  imagesOutputDir: string;
}

export function getConfig(overrides?: Partial<AppConfig>): AppConfig {
  const openaiApiKey = envSecret(process.env.OPENAI_API_KEY);
  const anthropicApiKey = envSecret(process.env.ANTHROPIC_API_KEY);
  const cursorApiKey = envSecret(process.env.CURSOR_API_KEY);
  const cursorReady = hasCursorAuth();
  const forced = process.env.LLM_PROVIDER?.toLowerCase();

  let provider: LlmProvider = "none";
  if (
    forced === "openai" ||
    forced === "anthropic" ||
    forced === "cursor"
  ) {
    provider = forced;
  } else if (openaiApiKey) {
    provider = "openai";
  } else if (anthropicApiKey) {
    provider = "anthropic";
  } else if (cursorReady) {
    // Prefer Cursor when no OpenAI/Anthropic keys but Cursor SDK auth exists.
    provider = "cursor";
  }

  const hasLlmCredentials =
    (provider === "openai" && Boolean(openaiApiKey)) ||
    (provider === "anthropic" && Boolean(anthropicApiKey)) ||
    (provider === "cursor" && cursorReady);
  const hasAyrshare = Boolean(envSecret(process.env.AYRSHARE_API_KEY));
  const engineEnvEarly = process.env.GENERATOR_ENGINE?.toLowerCase();
  const prefersThirdParty =
    engineEnvEarly === "third_party" || engineEnvEarly === "hybrid";
  // Third-party / hybrid can run live with only Ayrshare; local needs an LLM key.
  const hasCredentials =
    hasLlmCredentials || (prefersThirdParty && hasAyrshare);

  const envDry = parseBool(process.env.DRY_RUN, false);
  const dryRun =
    overrides?.dryRun !== undefined
      ? overrides.dryRun
      : envDry || !hasCredentials;

  // Product requirement: min 2, max 3 critique loops
  const minLoops = Math.min(3, Math.max(2, parseNumber(process.env.MIN_LOOPS, 2)));
  const maxLoops = Math.min(3, Math.max(minLoops, parseNumber(process.env.MAX_LOOPS, 3)));

  const imageProviderEnv = process.env.IMAGE_PROVIDER?.toLowerCase();
  let imageProvider: ImageProvider =
    imageProviderEnv === "mock"
      ? "mock"
      : imageProviderEnv === "canva"
        ? "canva"
        : imageProviderEnv === "openai"
          ? "openai"
          : openaiApiKey
            ? "openai"
            : "mock";

  // dryRun still uses placeholder PNGs; canva keeps writing design briefs in the orchestrator
  if (dryRun && imageProvider !== "canva") {
    imageProvider = "mock";
  }

  const engineEnv = process.env.GENERATOR_ENGINE?.toLowerCase();
  const generatorEngine: GeneratorEngine =
    engineEnv === "third_party" || engineEnv === "hybrid" || engineEnv === "local"
      ? engineEnv
      : "local";

  const publishViaEnv = process.env.PUBLISH_VIA?.toLowerCase();
  const publishVia: PublishVia =
    publishViaEnv === "ayrshare" ||
    publishViaEnv === "local" ||
    publishViaEnv === "linkedin_local" ||
    publishViaEnv === "taplio" ||
    publishViaEnv === "none" ||
    publishViaEnv === "auto"
      ? (publishViaEnv as PublishVia)
      : // CMA often unavailable — default to Ayrshare publish-only when key is present.
        hasAyrshare
        ? "ayrshare"
        : "linkedin_local";

  // Keep provider=cursor visible when forced even if dry-run (auth missing),
  // so generateStructured can surface a clear Cursor auth error.
  const effectiveProvider: LlmProvider = dryRun
    ? provider === "cursor" && forced === "cursor"
      ? "cursor"
      : "none"
    : provider;

  const resolvedImageProvider =
    overrides?.imageProvider ??
    (overrides?.dryRun === true && imageProvider !== "canva"
      ? ("mock" as const)
      : imageProvider);

  return {
    dryRun,
    provider: effectiveProvider,
    openaiApiKey,
    anthropicApiKey,
    cursorApiKey,
    openaiModel: process.env.OPENAI_MODEL || "gpt-4o",
    anthropicModel: process.env.ANTHROPIC_MODEL || "claude-sonnet-4-20250514",
    cursorModel: process.env.CURSOR_MODEL || "composer-2.5",
    imageProvider: resolvedImageProvider,
    openaiImageModel: process.env.OPENAI_IMAGE_MODEL || "gpt-image-1",
    generatorEngine,
    publishVia,
    minLoops,
    maxLoops,
    passScore: parseNumber(process.env.PASS_SCORE, 7),
    dataDir: path.join(PROJECT_ROOT, "data"),
    imagesOutputDir: path.join(PROJECT_ROOT, "output", "images"),
    ...overrides,
    ...(overrides?.dryRun !== undefined ? { dryRun: overrides.dryRun } : {}),
    // Preserve IMAGE_PROVIDER=canva under dry-run (placeholders + MCP brief).
    ...(overrides?.dryRun === true
      ? {
          provider: "none" as const,
          imageProvider:
            overrides.imageProvider ??
            (imageProvider === "canva" ? ("canva" as const) : ("mock" as const)),
        }
      : {}),
  };
}

export interface AyrshareConfig {
  /** When true, mock generate/publish — no Ayrshare network calls. */
  dryRun: boolean;
  apiKey?: string;
  /** Optional sub-profile key (Business plans). */
  profileKey?: string;
  baseUrl: string;
}

/**
 * Ayrshare credentials. `AYRSHARE_DRY_RUN=1` or missing API key → mock client.
 * Global `DRY_RUN=1` also forces the mock path.
 */
export function getAyrshareConfig(
  overrides?: Partial<AyrshareConfig>,
): AyrshareConfig {
  const apiKey =
    envSecret(overrides?.apiKey) ||
    envSecret(process.env.AYRSHARE_API_KEY) ||
    undefined;
  const profileKey =
    envSecret(overrides?.profileKey) ||
    envSecret(process.env.AYRSHARE_PROFILE_KEY) ||
    undefined;
  const envDry =
    parseBool(process.env.AYRSHARE_DRY_RUN, false) ||
    parseBool(process.env.DRY_RUN, false);
  const dryRun =
    overrides?.dryRun !== undefined
      ? overrides.dryRun
      : envDry || !apiKey;

  return {
    dryRun,
    apiKey,
    profileKey,
    baseUrl:
      overrides?.baseUrl?.trim() ||
      process.env.AYRSHARE_BASE_URL?.trim() ||
      "https://api.ayrshare.com/api",
  };
}

/**
 * Resolve publish path from request/engine defaults.
 *
 * 1. Explicit taplio | linkedin_local | none | ayrshare
 * 2. Legacy `local` → linkedin_local
 * 3. `auto`: Ayrshare when AYRSHARE_API_KEY set → else LinkedIn local
 *    (token+URN) → Taplio (TAPLIO_MCP=1) → `none` (download package)
 *
 * Ayrshare here is publish-only (`/api/post`). AI generate stays off unless
 * `AYRSHARE_AI_GENERATE=1` (Max Pack).
 */
export function resolvePublishVia(
  publishVia: PublishVia | undefined,
  _generatorEngine?: GeneratorEngine,
): ResolvedPublishVia {
  const via = publishVia ?? getConfig().publishVia;

  if (via === "ayrshare") return "ayrshare";
  if (via === "taplio") return "taplio";
  if (via === "none") return "none";
  if (via === "linkedin_local" || via === "local") return "linkedin_local";

  // auto — prefer Ayrshare Page publish when key exists (no CMA required)
  if (envSecret(process.env.AYRSHARE_API_KEY)) return "ayrshare";
  const li = getLinkedInConfig();
  if (li.accessToken && li.authorUrn) return "linkedin_local";
  if (isTaplioPublishAvailable()) return "taplio";
  return "none";
}

/**
 * Taplio MCP is Cursor-chat OAuth today. Opt-in via env until a Node Taplio
 * client lands — Express then returns download package + Taplio hints.
 */
export function isTaplioPublishAvailable(): boolean {
  return parseBool(process.env.TAPLIO_MCP, false) ||
    parseBool(process.env.TAPLIO_AVAILABLE, false);
}

export type EnvPresence = "SET" | "EMPTY";

/** Non-secret readiness snapshot for /api/health and troubleshooting. */
export function getPublishReadiness(): {
  env: Record<string, EnvPresence | string>;
  canLiveAyrshare: boolean;
  canLiveLocalLinkedIn: boolean;
  blockers: string[];
  companyPageNotes: string[];
} {
  const presence = (key: string): EnvPresence =>
    process.env[key]?.trim() ? "SET" : "EMPTY";

  const ayrKey = presence("AYRSHARE_API_KEY");
  const ayrProfile = presence("AYRSHARE_PROFILE_KEY");
  const liToken = presence("LINKEDIN_ACCESS_TOKEN");
  const liAuthor = presence("LINKEDIN_AUTHOR_URN");
  const ayrDry = parseBool(process.env.AYRSHARE_DRY_RUN, false);
  const liDry = parseBool(process.env.LINKEDIN_DRY_RUN, false);
  const globalDry = parseBool(process.env.DRY_RUN, false);
  const authorUrn = process.env.LINKEDIN_AUTHOR_URN?.trim() || "";

  const canLiveAyrshare = ayrKey === "SET" && !ayrDry && !globalDry;
  const liTokenRaw = process.env.LINKEDIN_ACCESS_TOKEN?.trim() || "";
  /** WPL_AP1.* (and other short values) are browser cookies, not CMA OAuth tokens. */
  const liTokenIsWplCookie =
    liToken === "SET" &&
    (/^WPL_/i.test(liTokenRaw) || liTokenRaw.length < 50);
  /**
   * Live org/person post via Images + Posts APIs — real OAuth token + URN +
   * LINKEDIN_DRY_RUN=0. WPL cookies do not count.
   */
  const canLiveLocalLinkedIn =
    liToken === "SET" &&
    liAuthor === "SET" &&
    !liDry &&
    !liTokenIsWplCookie;

  const blockers: string[] = [];
  if (liToken === "EMPTY") {
    blockers.push(
      "paste LINKEDIN_ACCESS_TOKEN in .env (see LINKEDIN_TOKEN_SETUP.md)",
    );
  }
  if (liTokenIsWplCookie) {
    blockers.push(
      "LINKEDIN_ACCESS_TOKEN looks like a WPL browser cookie — use Ayrshare Page publish or a CMA OAuth token (see LINKEDIN_TOKEN_SETUP.md)",
    );
  }
  if (liAuthor === "EMPTY") {
    blockers.push(
      "set LINKEDIN_AUTHOR_URN in .env (Beta Works: urn:li:organization:120904548)",
    );
  }
  if (liDry) blockers.push("LINKEDIN_DRY_RUN=1 — local LinkedIn publisher mocks");
  if (globalDry) blockers.push("DRY_RUN=1 — craft/images may mock");
  if (ayrDry) {
    blockers.push(
      "AYRSHARE_DRY_RUN=1 — Ayrshare publish mocked (set 0 for live Page posts)",
    );
  }

  const companyPageNotes: string[] = [
    "Target: Beta Works LinkedIn company page (organization:120904548).",
    "Default publish when AYRSHARE_API_KEY set: ayrshare (publish-only /api/post → Page).",
    "Craft stays Cursor/local + Canva; keep AYRSHARE_AI_GENERATE=0 (not Max Pack AI generate).",
    "linkedin_local needs Community Management API + w_organization_social — use when approved.",
    "Local publisher: LINKEDIN_AUTHOR_URN must be urn:li:organization:… for company page.",
  ];
  if (
    authorUrn &&
    !authorUrn.startsWith("urn:li:organization:") &&
    authorUrn.startsWith("urn:li:person:")
  ) {
    companyPageNotes.push(
      "LINKEDIN_AUTHOR_URN is a person URN — posts go to a personal profile, not Beta Works Page.",
    );
  }

  return {
    env: {
      LLM_PROVIDER: process.env.LLM_PROVIDER?.trim() || "",
      CURSOR_API_KEY: presence("CURSOR_API_KEY"),
      OPENAI_API_KEY: presence("OPENAI_API_KEY"),
      ANTHROPIC_API_KEY: presence("ANTHROPIC_API_KEY"),
      AYRSHARE_API_KEY: ayrKey,
      AYRSHARE_PROFILE_KEY: ayrProfile,
      AYRSHARE_DRY_RUN: String(process.env.AYRSHARE_DRY_RUN ?? ""),
      LINKEDIN_ACCESS_TOKEN: liToken,
      LINKEDIN_AUTHOR_URN: liAuthor,
      LINKEDIN_DRY_RUN: String(process.env.LINKEDIN_DRY_RUN ?? ""),
      DRY_RUN: String(process.env.DRY_RUN ?? ""),
      GENERATOR_ENGINE: process.env.GENERATOR_ENGINE?.trim() || "local",
      AYRSHARE_AI_GENERATE: process.env.AYRSHARE_AI_GENERATE?.trim() || "0",
      IMAGE_PROVIDER: process.env.IMAGE_PROVIDER?.trim() || "canva",
      PUBLISH_VIA:
        process.env.PUBLISH_VIA?.trim() ||
        (ayrKey === "SET" ? "ayrshare" : "linkedin_local"),
      TAPLIO_MCP: process.env.TAPLIO_MCP?.trim() || "0",
    },
    canLiveAyrshare,
    canLiveLocalLinkedIn,
    blockers,
    companyPageNotes,
  };
}

export function resolveLoopBounds(cfg: AppConfig): {
  minLoops: number;
  maxLoops: number;
} {
  const minLoops = Math.min(3, Math.max(2, cfg.minLoops));
  const maxLoops = Math.min(3, Math.max(minLoops, cfg.maxLoops));
  return { minLoops, maxLoops };
}

export interface LinkedInConfig {
  /** When true, log post payload and return a fake post URL — no LinkedIn network calls. */
  dryRun: boolean;
  accessToken?: string;
  authorUrn?: string;
  /** LinkedIn-Version header YYYYMM (default 202605). */
  apiVersion: string;
}

/**
 * LinkedIn publish credentials. Separate from LLM `DRY_RUN`.
 * `LINKEDIN_DRY_RUN=1` (or missing token/author) → mock publish.
 */
export function getLinkedInConfig(
  overrides?: Partial<LinkedInConfig>,
): LinkedInConfig {
  const accessToken =
    overrides?.accessToken?.trim() ||
    process.env.LINKEDIN_ACCESS_TOKEN?.trim() ||
    undefined;
  const authorUrn =
    overrides?.authorUrn?.trim() ||
    process.env.LINKEDIN_AUTHOR_URN?.trim() ||
    undefined;
  const envDry = parseBool(process.env.LINKEDIN_DRY_RUN, false);
  const dryRun =
    overrides?.dryRun !== undefined
      ? overrides.dryRun
      : envDry || !accessToken || !authorUrn;

  return {
    dryRun,
    accessToken,
    authorUrn,
    apiVersion:
      overrides?.apiVersion?.trim() ||
      process.env.LINKEDIN_API_VERSION?.trim() ||
      "202605",
  };
}
