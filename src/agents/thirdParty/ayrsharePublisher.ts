/**
 * Publish via Ayrshare LinkedIn connector.
 *
 * Media strategy (Free/Basic plans often block `/api/media/upload`):
 * 1. When logo burn-in was applied, prefer uploading the local composited PNG
 *    (Canva export URLs lack the official logo)
 * 2. Else prefer HTTPS Canva `export-design` URLs as `mediaUrls`
 * 3. Otherwise upload local PNGs via `/api/media/upload`
 * 4. On HTTP 403 Premium/Business for logo-composited locals, try a short-lived
 *    public HTTPS host of the composited PNG, then fall back to Canva export
 *
 * HARD RULE: live publish (API key + AYRSHARE_DRY_RUN=0) NEVER posts text-only.
 * mediaUrls must be non-empty after resolve, or we refuse before calling /api/post.
 */

import { access } from "node:fs/promises";
import path from "node:path";
import { getAyrshareConfig, PROJECT_ROOT } from "../../config.js";
import {
  MISSING_PUBLISH_MEDIA_ERROR,
  MissingPublishMediaError,
  resolveExistingPngPaths,
} from "../../lib/assertPublishMedia.js";
import {
  FREE_PLAN_WARNING,
  sanitizeCaptionForPublish,
} from "../../lib/publishCaption.js";
import type { LinkedInStaticPostPackage } from "../../types.js";
import {
  ayrsharePublishPost,
  ayrshareUploadMedia,
  isAyrshareConfigured,
  isAyrshareMediaUploadPremiumRequired,
} from "./ayrshareClient.js";

export const AYRSHARE_PUBLISH_AGENT = "AyrsharePublisher";

/**
 * Process-lifetime: once `/api/media/upload` returns Premium/Business 403,
 * skip further local uploads and prefer Canva HTTPS URLs.
 */
let ayrshareMediaUploadPremiumBlocked = false;

/** Test/helper — reset session Premium-block detection. */
export function resetAyrshareMediaUploadPremiumBlock(): void {
  ayrshareMediaUploadPremiumBlocked = false;
}

export function isAyrshareMediaUploadPremiumBlocked(): boolean {
  return ayrshareMediaUploadPremiumBlocked;
}

export interface AyrsharePublishArgs {
  package: LinkedInStaticPostPackage;
  /**
   * Mix of public https URLs and/or local filesystem / relative output paths.
   * Local files are uploaded to Ayrshare media first (unless Canva export URLs preferred).
   */
  mediaUrls?: string[];
  /** Explicit local absolute/relative paths (merged with mediaUrls). */
  localImagePaths?: string[];
  /**
   * Canva design metadata (`exportUrls` / `export_urls`) used as preferred
   * mediaUrls and as fallback when local upload is Premium-gated.
   */
  canvaDesign?: unknown;
  /** Explicit Canva export HTTPS URLs (merged with canvaDesign + image metadata). */
  canvaExportUrls?: string[];
  dryRun?: boolean;
}

export interface AyrsharePublisherResult {
  ok: boolean;
  dryRun: boolean;
  linkedin_post_id: string | null;
  linkedin_post_url: string | null;
  upload_results: Array<{
    localPath: string;
    ok: boolean;
    dryRun?: boolean;
    skipped?: boolean;
    skipReason?: string;
    error?: string;
    publicUrl?: string;
    source?: "http" | "ayrshare_upload" | "canva_export" | "canva_fallback";
  }>;
  manifest: Record<string, unknown>;
  agentRan: typeof AYRSHARE_PUBLISH_AGENT;
  error?: string;
  requestPayload?: Record<string, unknown>;
  id?: string | null;
  url?: string | null;
  postUrl?: string | null;
  message?: string;
  warnings?: string[];
  freePlanWatermark?: boolean;
}

function isHttpUrl(u: string): boolean {
  return u.startsWith("https://") || u.startsWith("http://");
}

/** True for Canva export-download / CDN HTTPS URLs suitable for Ayrshare mediaUrls. */
export function isCanvaExportHttpsUrl(u: string): boolean {
  if (!u.startsWith("https://")) return false;
  try {
    const url = new URL(u);
    const host = url.hostname.toLowerCase();
    // Design/edit pages are not downloadable media.
    if (host === "www.canva.com" || host === "canva.com") return false;
    if (host === "export-download.canva.com") return true;
    if (
      host.endsWith(".canva.com") &&
      /(export|download)/i.test(`${host}${url.pathname}`)
    ) {
      return true;
    }
    return (
      host.includes("canva") &&
      /\.(png|jpe?g|webp)(\?|$)/i.test(`${url.pathname}${url.search}`)
    );
  } catch {
    return false;
  }
}

function pushUniqueHttps(out: string[], seen: Set<string>, raw: unknown): void {
  if (typeof raw !== "string") return;
  const u = raw.trim();
  if (!u || seen.has(u) || !isHttpUrl(u)) return;
  if (!u.startsWith("https://")) return;
  seen.add(u);
  out.push(u);
}

function walkForCanvaHttpsUrls(
  node: unknown,
  out: string[],
  seen: Set<string>,
  depth = 0,
): void {
  if (node == null || depth > 6) return;
  if (typeof node === "string") {
    if (isCanvaExportHttpsUrl(node)) pushUniqueHttps(out, seen, node);
    return;
  }
  if (Array.isArray(node)) {
    for (const item of node) walkForCanvaHttpsUrls(item, out, seen, depth + 1);
    return;
  }
  if (typeof node !== "object") return;
  const obj = node as Record<string, unknown>;
  for (const key of [
    "exportUrls",
    "export_urls",
    "canvaExportUrl",
    "canvaExportUrls",
    "mediaUrls",
    "url",
  ]) {
    const v = obj[key];
    if (typeof v === "string" && isCanvaExportHttpsUrl(v)) {
      pushUniqueHttps(out, seen, v);
    } else if (Array.isArray(v)) {
      for (const item of v) {
        if (typeof item === "string" && isCanvaExportHttpsUrl(item)) {
          pushUniqueHttps(out, seen, item);
        }
      }
    }
  }
  // Light recurse for nested image/canvaDesign bags
  for (const v of Object.values(obj)) {
    if (v && typeof v === "object") {
      walkForCanvaHttpsUrls(v, out, seen, depth + 1);
    }
  }
}

/**
 * Collect HTTPS Canva export URLs from canvaDesign, image rows, and explicit lists.
 */
export function collectCanvaExportHttpsUrls(args: {
  canvaDesign?: unknown;
  canvaExportUrls?: string[];
  mediaUrls?: string[];
  package?: LinkedInStaticPostPackage;
}): string[] {
  const out: string[] = [];
  const seen = new Set<string>();

  for (const u of args.canvaExportUrls ?? []) {
    if (isCanvaExportHttpsUrl(u)) pushUniqueHttps(out, seen, u);
  }
  for (const u of args.mediaUrls ?? []) {
    if (isCanvaExportHttpsUrl(u)) pushUniqueHttps(out, seen, u);
  }

  walkForCanvaHttpsUrls(args.canvaDesign, out, seen);

  const images = args.package?.generated_images ?? [];
  for (const img of images) {
    const row = img as {
      canvaExportUrl?: string;
      url?: string;
    };
    if (row.canvaExportUrl && isCanvaExportHttpsUrl(row.canvaExportUrl)) {
      pushUniqueHttps(out, seen, row.canvaExportUrl);
    }
    if (row.url && isCanvaExportHttpsUrl(row.url)) {
      pushUniqueHttps(out, seen, row.url);
    }
  }

  return out;
}

function resolveLocalPath(p: string): string {
  if (path.isAbsolute(p)) return p;
  const cleaned = p.replace(/^\.\//, "").replace(/^\//, "");
  return path.join(PROJECT_ROOT, cleaned);
}

async function fileExists(p: string): Promise<boolean> {
  try {
    await access(p);
    return true;
  } catch {
    return false;
  }
}

function isLiveAyrshare(dryRun?: boolean): boolean {
  const cfg = getAyrshareConfig(
    dryRun !== undefined ? { dryRun } : undefined,
  );
  return Boolean(cfg.apiKey) && !cfg.dryRun;
}

function packageHasLogoOverlay(pkg?: LinkedInStaticPostPackage): boolean {
  return Boolean(
    pkg?.generated_images?.some(
      (img) => (img as { logoOverlayApplied?: boolean }).logoOverlayApplied,
    ),
  );
}

/**
 * Host a local PNG at a short-lived public HTTPS URL so Ayrshare Free/Basic
 * can attach logo-composited creatives without `/api/media/upload`.
 * Tries catbox then 0x0.st. Returns undefined on failure.
 */
export async function hostLocalPngTemporarily(
  localPath: string,
): Promise<string | undefined> {
  const abs = resolveLocalPath(localPath);
  if (!(await fileExists(abs))) return undefined;

  try {
    const bytes = await import("node:fs/promises").then((m) => m.readFile(abs));
    const fileName = path.basename(abs) || "logo-composited.png";

    // catbox.moe — anonymous temporary upload
    try {
      const form = new FormData();
      form.append("reqtype", "fileupload");
      form.append(
        "fileToUpload",
        new Blob([bytes], { type: "image/png" }),
        fileName,
      );
      const res = await fetch("https://catbox.moe/user/api.php", {
        method: "POST",
        body: form,
      });
      const text = (await res.text()).trim();
      if (res.ok && /^https:\/\//i.test(text)) {
        console.info(
          `[Ayrshare] Hosted logo-composited PNG at temporary HTTPS URL (catbox)`,
        );
        return text;
      }
    } catch (err) {
      console.warn(
        `[Ayrshare] catbox host failed: ${(err as Error).message}`,
      );
    }

    // 0x0.st fallback
    try {
      const form = new FormData();
      form.append(
        "file",
        new Blob([bytes], { type: "image/png" }),
        fileName,
      );
      const res = await fetch("https://0x0.st", {
        method: "POST",
        body: form,
      });
      const text = (await res.text()).trim();
      if (res.ok && /^https:\/\//i.test(text)) {
        console.info(
          `[Ayrshare] Hosted logo-composited PNG at temporary HTTPS URL (0x0.st)`,
        );
        return text;
      }
    } catch (err) {
      console.warn(
        `[Ayrshare] 0x0.st host failed: ${(err as Error).message}`,
      );
    }
  } catch (err) {
    console.warn(
      `[Ayrshare] Temporary host failed: ${(err as Error).message}`,
    );
  }
  return undefined;
}

/**
 * Resolve media list → public https URLs.
 * Prefers logo-composited locals when burn-in applied; else Canva export HTTPS;
 * uploads locals when needed; falls back to temp host / Canva on Premium gate.
 */
export async function resolveAyrshareMediaUrls(args: {
  mediaUrls?: string[];
  localImagePaths?: string[];
  canvaDesign?: unknown;
  canvaExportUrls?: string[];
  package?: LinkedInStaticPostPackage;
  dryRun?: boolean;
  /**
   * When true (logo burn-in on local PNGs), try local upload / temp host BEFORE
   * preferring raw Canva export URLs (which lack the logo).
   */
  preferLogoCompositedLocal?: boolean;
}): Promise<{
  mediaUrls: string[];
  upload_results: AyrsharePublisherResult["upload_results"];
  usedCanvaExport: boolean;
  skippedLocalUploadForCanva: boolean;
  premiumFallbackUsed: boolean;
  usedTempHost?: boolean;
  logoOnLiveMedia?: boolean;
}> {
  const upload_results: AyrsharePublisherResult["upload_results"] = [];
  const mediaUrls: string[] = [];
  const seenMedia = new Set<string>();
  let usedCanvaExport = false;
  let skippedLocalUploadForCanva = false;
  let premiumFallbackUsed = false;
  let usedTempHost = false;
  let logoOnLiveMedia = false;

  const preferLogo =
    args.preferLogoCompositedLocal ?? packageHasLogoOverlay(args.package);

  const canvaPool = collectCanvaExportHttpsUrls({
    canvaDesign: args.canvaDesign,
    canvaExportUrls: args.canvaExportUrls,
    mediaUrls: args.mediaUrls,
    package: args.package,
  });
  let canvaIdx = 0;
  const takeCanvaFallback = (): string | undefined => {
    while (canvaIdx < canvaPool.length) {
      const u = canvaPool[canvaIdx++]!;
      if (!seenMedia.has(u)) return u;
    }
    return undefined;
  };

  // Prefer Canva export URLs first ONLY when we are NOT shipping a logo burn-in.
  const preferCanvaFirst =
    !preferLogo &&
    (canvaPool.length > 0 || ayrshareMediaUploadPremiumBlocked);

  if (preferCanvaFirst && canvaPool.length > 0) {
    for (const u of canvaPool) {
      if (seenMedia.has(u)) continue;
      seenMedia.add(u);
      mediaUrls.push(u);
      usedCanvaExport = true;
      skippedLocalUploadForCanva = true;
      upload_results.push({
        localPath: u,
        ok: true,
        dryRun: Boolean(args.dryRun),
        publicUrl: u,
        source: "canva_export",
        skipReason:
          "Preferred Canva export HTTPS URL as mediaUrls (skip Ayrshare /api/media/upload)",
      });
    }
    return {
      mediaUrls,
      upload_results,
      usedCanvaExport,
      skippedLocalUploadForCanva,
      premiumFallbackUsed,
      usedTempHost,
      logoOnLiveMedia,
    };
  }

  const candidates = [
    ...(args.mediaUrls ?? []),
    ...(args.localImagePaths ?? []),
  ];

  // When logo burn-in: ensure package generated_images local paths are candidates.
  if (preferLogo && args.package?.generated_images) {
    for (const img of args.package.generated_images) {
      if (img.path) candidates.push(img.path);
    }
  }

  const seenCandidates = new Set<string>();
  const seenLocalAbs = new Set<string>();

  for (const raw of candidates) {
    if (!raw || seenCandidates.has(raw)) continue;
    seenCandidates.add(raw);

    if (isHttpUrl(raw)) {
      if (seenMedia.has(raw)) continue;
      seenMedia.add(raw);
      mediaUrls.push(raw);
      upload_results.push({
        localPath: raw,
        ok: true,
        dryRun: Boolean(args.dryRun),
        publicUrl: raw,
        source: isCanvaExportHttpsUrl(raw) ? "canva_export" : "http",
      });
      if (isCanvaExportHttpsUrl(raw)) usedCanvaExport = true;
      continue;
    }

    const abs = resolveLocalPath(raw);
    if (seenLocalAbs.has(abs)) continue;
    seenLocalAbs.add(abs);
    if (!(await fileExists(abs))) {
      upload_results.push({
        localPath: raw,
        ok: false,
        skipped: true,
        skipReason: `Local image not found: ${abs}`,
      });
      continue;
    }

    if (ayrshareMediaUploadPremiumBlocked && !preferLogo) {
      const fallback = takeCanvaFallback();
      if (fallback) {
        seenMedia.add(fallback);
        mediaUrls.push(fallback);
        usedCanvaExport = true;
        premiumFallbackUsed = true;
        skippedLocalUploadForCanva = true;
        upload_results.push({
          localPath: abs,
          ok: true,
          publicUrl: fallback,
          source: "canva_fallback",
          skipReason:
            "Skipped /api/media/upload (Premium/Business required) — using Canva export HTTPS URL",
        });
      } else {
        upload_results.push({
          localPath: abs,
          ok: false,
          skipped: true,
          skipReason:
            "Ayrshare /api/media/upload requires Premium/Business; no Canva export HTTPS URL available",
          error:
            "Ayrshare media upload Premium/Business required and no Canva export URL fallback",
        });
      }
      continue;
    }

    const uploaded = await ayrshareUploadMedia(
      {
        localPath: abs,
        fileName: path.basename(abs),
        description: preferLogo
          ? "Beta Works LinkedIn Post Factory (logo burn-in)"
          : "Beta Works LinkedIn Post Factory",
      },
      { dryRun: args.dryRun },
    );

    if (uploaded.ok && uploaded.url) {
      if (!seenMedia.has(uploaded.url)) {
        seenMedia.add(uploaded.url);
        mediaUrls.push(uploaded.url);
      }
      if (preferLogo) logoOnLiveMedia = true;
      upload_results.push({
        localPath: abs,
        ok: true,
        dryRun: uploaded.dryRun,
        publicUrl: uploaded.url,
        source: "ayrshare_upload",
      });
      continue;
    }

    const errMsg = uploaded.error ?? "Upload failed";
    const premium =
      uploaded.premiumRequired ||
      isAyrshareMediaUploadPremiumRequired(errMsg, uploaded.statusCode);

    if (premium) {
      ayrshareMediaUploadPremiumBlocked = true;
    }

    // Logo burn-in path: try temporary public host before Canva (no-logo) fallback.
    if (preferLogo) {
      const hosted = await hostLocalPngTemporarily(abs);
      if (hosted) {
        seenMedia.add(hosted);
        mediaUrls.push(hosted);
        usedTempHost = true;
        logoOnLiveMedia = true;
        upload_results.push({
          localPath: abs,
          ok: true,
          publicUrl: hosted,
          source: "http",
          error: errMsg,
          skipReason:
            "Ayrshare /api/media/upload blocked — hosted logo-composited PNG at temporary HTTPS URL",
        });
        continue;
      }
    }

    if (premium || preferLogo) {
      const fallback = takeCanvaFallback();
      if (fallback) {
        seenMedia.add(fallback);
        mediaUrls.push(fallback);
        usedCanvaExport = true;
        premiumFallbackUsed = true;
        upload_results.push({
          localPath: abs,
          ok: true,
          publicUrl: fallback,
          source: "canva_fallback",
          error: errMsg,
          skipReason: preferLogo
            ? "Could not host logo-composited PNG — fell back to Canva export (logo may be missing on live image)"
            : "Ayrshare /api/media/upload 403 Premium/Business — fell back to Canva export HTTPS URL",
        });
        continue;
      }
    }

    upload_results.push({
      localPath: abs,
      ok: false,
      error: errMsg,
    });
  }

  // Last resort: if still empty but Canva URLs exist, use them.
  if (mediaUrls.length < 1 && canvaPool.length > 0) {
    for (const u of canvaPool) {
      if (seenMedia.has(u)) continue;
      seenMedia.add(u);
      mediaUrls.push(u);
      usedCanvaExport = true;
      premiumFallbackUsed = true;
      upload_results.push({
        localPath: u,
        ok: true,
        dryRun: Boolean(args.dryRun),
        publicUrl: u,
        source: "canva_fallback",
        skipReason: "Last-resort Canva export HTTPS URL as mediaUrls",
      });
    }
  }

  return {
    mediaUrls,
    upload_results,
    usedCanvaExport,
    skippedLocalUploadForCanva,
    premiumFallbackUsed,
    usedTempHost,
    logoOnLiveMedia,
  };
}

function blockedNoMediaResult(args: {
  dryRun: boolean;
  upload_results: AyrsharePublisherResult["upload_results"];
  detail: string;
}): AyrsharePublisherResult {
  return {
    ok: false,
    dryRun: args.dryRun,
    linkedin_post_id: null,
    linkedin_post_url: null,
    upload_results: args.upload_results,
    manifest: {
      mode: "blocked_no_media",
      notes: [MISSING_PUBLISH_MEDIA_ERROR, args.detail],
      mediaUrls: [],
    },
    agentRan: AYRSHARE_PUBLISH_AGENT,
    error: MISSING_PUBLISH_MEDIA_ERROR,
    message: `${MISSING_PUBLISH_MEDIA_ERROR} ${args.detail}`,
  };
}

export async function publishViaAyrshare(
  args: AyrsharePublishArgs,
): Promise<AyrsharePublisherResult> {
  if (!isAyrshareConfigured({ dryRun: args.dryRun })) {
    return {
      ok: false,
      dryRun: Boolean(args.dryRun),
      linkedin_post_id: null,
      linkedin_post_url: null,
      upload_results: [],
      manifest: {
        mode: "ayrshare",
        notes: ["AYRSHARE_API_KEY missing and not in dry-run"],
      },
      agentRan: AYRSHARE_PUBLISH_AGENT,
      error:
        "Ayrshare not configured (set AYRSHARE_API_KEY or DRY_RUN/AYRSHARE_DRY_RUN)",
    };
  }

  const live = isLiveAyrshare(args.dryRun);
  const canvaPool = collectCanvaExportHttpsUrls({
    canvaDesign: args.canvaDesign,
    canvaExportUrls: args.canvaExportUrls,
    mediaUrls: args.mediaUrls,
    package: args.package,
  });

  const candidateRefs = [
    ...(args.mediaUrls ?? []),
    ...(args.localImagePaths ?? []),
  ].map((p) => ({ path: p }));

  // BEFORE any Ayrshare network call: live publish needs real PNGs on disk
  // or already-public https URLs (including Canva export URLs).
  const localPngs = await resolveExistingPngPaths(candidateRefs);
  const httpCandidates = [
    ...candidateRefs
      .map((c) => c.path)
      .filter((p): p is string => Boolean(p && isHttpUrl(p))),
    ...canvaPool,
  ];

  if (live && localPngs.length < 1 && httpCandidates.length < 1) {
    throw new MissingPublishMediaError(
      `${MISSING_PUBLISH_MEDIA_ERROR} No local PNG files or Canva export HTTPS URLs found before Ayrshare publish.`,
    );
  }

  const {
    mediaUrls,
    upload_results,
    usedCanvaExport,
    skippedLocalUploadForCanva,
    premiumFallbackUsed,
    usedTempHost,
    logoOnLiveMedia,
  } = await resolveAyrshareMediaUrls({
    mediaUrls: args.mediaUrls,
    localImagePaths: args.localImagePaths,
    canvaDesign: args.canvaDesign,
    canvaExportUrls: args.canvaExportUrls,
    package: args.package,
    dryRun: args.dryRun,
    preferLogoCompositedLocal: packageHasLogoOverlay(args.package),
  });

  // AFTER resolve: live publish still must have mediaUrls — never fall through to text-only.
  if (mediaUrls.length < 1) {
    const detail =
      upload_results
        .filter((u) => !u.ok)
        .map((u) => u.error || u.skipReason || u.localPath)
        .join("; ") || "resolve produced zero mediaUrls";
    if (live) {
      return blockedNoMediaResult({
        dryRun: false,
        upload_results,
        detail,
      });
    }
    return blockedNoMediaResult({
      dryRun: true,
      upload_results,
      detail: `Dry-run also requires images for mediaUrls assertion. ${detail}`,
    });
  }

  const caption = sanitizeCaptionForPublish(args.package.caption, {
    hasMedia: true,
  });

  const published = await ayrsharePublishPost(
    {
      post: caption,
      platforms: ["linkedin"],
      mediaUrls,
      firstComment: args.package.firstComment,
    },
    { dryRun: args.dryRun },
  );

  const warnings = [
    ...(published.warnings ?? []),
    ...(published.dryRun ? [] : [FREE_PLAN_WARNING]),
  ];
  const uniqueWarnings = [...new Set(warnings)];

  const notes = [
    "Published via Ayrshare /api/post → linkedin",
    logoOnLiveMedia
      ? "Live media includes official Beta Works logo burn-in"
      : usedCanvaExport
        ? "Live media used Canva export URL (logo burn-in may be absent if local upload was blocked)"
        : "Live media from uploaded local PNG(s)",
    usedCanvaExport
      ? `Attached ${mediaUrls.length} media URL(s) via Canva export HTTPS (preferred/fallback; local /api/media/upload skipped or Premium-gated)`
      : `Attached ${mediaUrls.length} media URL(s) (local files uploaded via /api/media/upload when needed)`,
    ...(usedTempHost
      ? [
          "Hosted logo-composited PNG at temporary public HTTPS URL for Ayrshare mediaUrls",
        ]
      : []),
    ...(skippedLocalUploadForCanva
      ? [
          "Skipped Ayrshare /api/media/upload — Canva export HTTPS URL used as mediaUrls (Free/Basic safe path)",
        ]
      : []),
    ...(premiumFallbackUsed
      ? [
          "Local /api/media/upload returned Premium/Business 403 — fell back to Canva export HTTPS URL",
        ]
      : []),
    ...upload_results
      .filter((u) => !u.ok)
      .map((u) => u.error || u.skipReason || `Failed: ${u.localPath}`),
  ];

  return {
    ok: published.ok,
    dryRun: published.dryRun,
    linkedin_post_id: published.linkedin_post_id,
    linkedin_post_url: published.linkedin_post_url,
    id: published.linkedin_post_id,
    url: published.linkedin_post_url,
    postUrl: published.linkedin_post_url,
    upload_results,
    manifest: {
      mode: "ayrshare_with_media",
      notes,
      mediaUrls,
      usedCanvaExport,
      skippedLocalUploadForCanva,
      premiumFallbackUsed,
      usedTempHost,
      logoOnLiveMedia,
      captionSanitized: caption !== args.package.caption,
      ayrshareId: published.id,
      postIds: published.postIds,
      freePlanWatermark: published.freePlanWatermark,
      warnings: uniqueWarnings,
    },
    agentRan: AYRSHARE_PUBLISH_AGENT,
    error: published.error,
    requestPayload: published.requestPayload,
    warnings: uniqueWarnings,
    freePlanWatermark: published.freePlanWatermark,
    message: published.dryRun
      ? "NOT LIVE — Ayrshare mock LinkedIn URL (no network post). Check AYRSHARE_API_KEY and AYRSHARE_DRY_RUN=0."
      : published.error,
  };
}
