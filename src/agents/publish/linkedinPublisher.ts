/**
 * LinkedInPublisher — uploads image assets and creates an organic post.
 *
 * Official APIs (Marketing Developer Platform / Community Management):
 * - Images API: POST /rest/images?action=initializeUpload → PUT binary → urn:li:image:…
 * - Posts API:  POST /rest/posts with commentary + content.media | content.multiImage
 *
 * Limitations (documented honestly — see PUBLISH.md):
 * - Organic "document carousel" (PDF swipe deck) is a separate Documents API path; this
 *   publisher posts PNG/JPG as single-image or multiImage (2–20). It does NOT create
 *   sponsored carousel ads (those require the Ads Carousel API).
 * - multiImage supports max 20 images. If more are provided we post the first 20 and
 *   record the remainder in the publish manifest (not uploaded).
 * - If only one image is available for a multi-slide package, we post that single image
 *   and note skipped slides in the manifest.
 * - Legacy UGC / Assets (vector) registerUpload is superseded by Images API; we use Images.
 */

import { readFile } from "node:fs/promises";
import path from "node:path";
import {
  getLinkedInConfig,
  PROJECT_ROOT,
  type LinkedInConfig,
} from "../../config.js";
import type { LinkedInStaticPostPackage } from "../../types.js";

const LINKEDIN_API = "https://api.linkedin.com";
/** Rest.li version header YYYYMM — keep in sync with LinkedIn Marketing API releases. */
const DEFAULT_LINKEDIN_VERSION = "202605";
const MULTI_IMAGE_MAX = 20;

export interface PublishImageInput {
  /** Absolute or project-relative filesystem path to PNG/JPG/GIF. */
  path: string;
  altText?: string;
  mimeType?: string;
  slideNumber?: number;
}

export interface ImageUploadResult {
  localPath: string;
  imageUrn?: string;
  ok: boolean;
  dryRun?: boolean;
  error?: string;
  skipped?: boolean;
  skipReason?: string;
}

export interface PublishManifest {
  mode: "single_image" | "multi_image" | "text_only";
  imagesProvided: number;
  imagesUploaded: number;
  imagesSkipped: Array<{ path: string; reason: string }>;
  notes: string[];
  authorUrn: string;
  commentaryPreview: string;
}

export interface LinkedInPublishResult {
  ok: boolean;
  dryRun: boolean;
  linkedin_post_id: string | null;
  linkedin_post_url: string | null;
  upload_results: ImageUploadResult[];
  manifest: PublishManifest;
  agentRan: "LinkedInPublisher";
  error?: string;
  /** Raw create-post payload (logged in dry-run; included for debugging when requested). */
  requestPayload?: Record<string, unknown>;
  /** UI / pipeline aliases */
  id?: string | null;
  url?: string | null;
  postUrl?: string | null;
  message?: string;
}

export interface PublishToLinkedInArgs {
  package: LinkedInStaticPostPackage;
  /** Also accepts pipeline `GeneratedImageAsset` rows. */
  images?: Array<PublishImageInput | Record<string, unknown>>;
  /** Explicit opt-in. Without this, publish is refused. */
  publish?: boolean;
  /** Override LINKEDIN_DRY_RUN. */
  linkedinDryRun?: boolean;
  /** Ignored for LinkedIn — use linkedinDryRun / LINKEDIN_DRY_RUN instead. */
  dryRun?: boolean;
  /** Override env token / author. */
  accessToken?: string;
  authorUrn?: string;
  linkedinVersion?: string;
  /** Pipeline may pass these; unused but accepted. */
  postType?: string;
  topic?: string;
  pkg?: LinkedInStaticPostPackage;
  generatedImages?: Array<PublishImageInput | Record<string, unknown>>;
}

export class LinkedInPublishError extends Error {
  constructor(
    message: string,
    readonly code:
      | "NOT_ENABLED"
      | "MISSING_CREDENTIALS"
      | "INVALID_AUTHOR"
      | "UPLOAD_FAILED"
      | "CREATE_FAILED"
      | "HTTP",
    readonly details?: unknown,
  ) {
    super(message);
    this.name = "LinkedInPublishError";
  }
}

function restHeaders(
  token: string,
  version: string,
  extra?: Record<string, string>,
): Record<string, string> {
  return {
    Authorization: `Bearer ${token}`,
    "Linkedin-Version": version,
    "X-Restli-Protocol-Version": "2.0.0",
    ...extra,
  };
}

function validateAuthorUrn(urn: string): void {
  if (
    !urn.startsWith("urn:li:person:") &&
    !urn.startsWith("urn:li:organization:")
  ) {
    throw new LinkedInPublishError(
      `LINKEDIN_AUTHOR_URN must be urn:li:person:… or urn:li:organization:… (got "${urn}")`,
      "INVALID_AUTHOR",
    );
  }
}

function guessMime(filePath: string, explicit?: string): string {
  if (explicit) return explicit;
  const ext = path.extname(filePath).toLowerCase();
  if (ext === ".jpg" || ext === ".jpeg") return "image/jpeg";
  if (ext === ".gif") return "image/gif";
  return "image/png";
}

function resolveLocalPath(filePath: string): string {
  if (path.isAbsolute(filePath)) return filePath;
  return path.join(PROJECT_ROOT, filePath);
}

/** Normalize pipeline assets (`path`, `slide_index`) into publisher inputs. */
export function normalizePublishImages(
  images: Array<PublishImageInput | Record<string, unknown>>,
  altFallback?: string,
): PublishImageInput[] {
  return images.map((raw, i) => {
    const row = raw as Record<string, unknown>;
    const p = String(row.path ?? row.filePath ?? "");
    return {
      path: resolveLocalPath(p),
      altText:
        (typeof row.altText === "string" && row.altText) ||
        altFallback ||
        undefined,
      mimeType:
        typeof row.mimeType === "string" ? row.mimeType : undefined,
      slideNumber:
        typeof row.slideNumber === "number"
          ? row.slideNumber
          : typeof row.slideIndex === "number"
            ? row.slideIndex
            : typeof row.slide_index === "number"
              ? row.slide_index
              : i + 1,
    };
  });
}

function postUrlFromId(postId: string): string {
  // Feed update URLs accept share / ugcPost URNs.
  return `https://www.linkedin.com/feed/update/${encodeURIComponent(postId)}`;
}

function buildCommentary(pkg: LinkedInStaticPostPackage): string {
  const tags = (pkg.hashtags ?? [])
    .map((h) => (h.startsWith("#") ? h : `#${h}`))
    .join(" ");
  const body = pkg.caption?.trim() || pkg.hook?.trim() || "";
  if (!tags) return body;
  if (body.includes(tags)) return body;
  return `${body}\n\n${tags}`.trim();
}

function selectImagesForPost(images: PublishImageInput[]): {
  toUpload: PublishImageInput[];
  skipped: Array<{ path: string; reason: string }>;
  mode: PublishManifest["mode"];
  notes: string[];
} {
  const notes: string[] = [];
  const skipped: Array<{ path: string; reason: string }> = [];

  if (!images.length) {
    notes.push(
      "No images provided — text-only LinkedIn posts are blocked by Post Factory.",
    );
    return { toUpload: [], skipped, mode: "text_only", notes };
  }

  if (images.length === 1) {
    return { toUpload: images, skipped, mode: "single_image", notes };
  }

  // multiImage requires 2–20. Cap at 20 and record the rest.
  if (images.length > MULTI_IMAGE_MAX) {
    const extra = images.slice(MULTI_IMAGE_MAX);
    for (const img of extra) {
      skipped.push({
        path: img.path,
        reason: `multiImage max is ${MULTI_IMAGE_MAX}; not uploaded`,
      });
    }
    notes.push(
      `Provided ${images.length} images; LinkedIn multiImage allows max ${MULTI_IMAGE_MAX}. Remaining noted in manifest.`,
    );
  }

  const toUpload = images.slice(0, MULTI_IMAGE_MAX);
  notes.push(
    "Organic multi-photo post via Posts API content.multiImage (not sponsored carousel ads; not PDF document carousel).",
  );
  return { toUpload, skipped, mode: "multi_image", notes };
}

async function initializeImageUpload(
  cfg: LinkedInConfig,
  version: string,
  ownerUrn: string,
): Promise<{ uploadUrl: string; imageUrn: string }> {
  const res = await fetch(
    `${LINKEDIN_API}/rest/images?action=initializeUpload`,
    {
      method: "POST",
      headers: restHeaders(cfg.accessToken!, version, {
        "Content-Type": "application/json",
      }),
      body: JSON.stringify({
        initializeUploadRequest: { owner: ownerUrn },
      }),
    },
  );

  const body = (await res.json().catch(() => ({}))) as {
    value?: { uploadUrl?: string; image?: string };
    message?: string;
    status?: number;
  };

  if (!res.ok) {
    throw new LinkedInPublishError(
      `Images initializeUpload failed (${res.status}): ${body.message ?? res.statusText}`,
      "UPLOAD_FAILED",
      body,
    );
  }

  const uploadUrl = body.value?.uploadUrl;
  const imageUrn = body.value?.image;
  if (!uploadUrl || !imageUrn) {
    throw new LinkedInPublishError(
      "Images initializeUpload missing uploadUrl or image URN",
      "UPLOAD_FAILED",
      body,
    );
  }
  return { uploadUrl, imageUrn };
}

async function putImageBinary(
  uploadUrl: string,
  token: string,
  bytes: Buffer,
  mimeType: string,
): Promise<void> {
  // Upload host is typically linkedin.com/dms-uploads — send Bearer + Content-Type only
  // (no Linkedin-Version on the binary PUT).
  const res = await fetch(uploadUrl, {
    method: "PUT",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": mimeType,
    },
    body: bytes,
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new LinkedInPublishError(
      `Image binary upload failed (${res.status}): ${text || res.statusText}`,
      "UPLOAD_FAILED",
      { status: res.status, body: text },
    );
  }
}

async function uploadOneImage(
  cfg: LinkedInConfig,
  version: string,
  ownerUrn: string,
  image: PublishImageInput,
): Promise<ImageUploadResult> {
  const localPath = resolveLocalPath(image.path);
  try {
    const bytes = await readFile(localPath);
    const mimeType = guessMime(localPath, image.mimeType);
    const { uploadUrl, imageUrn } = await initializeImageUpload(
      cfg,
      version,
      ownerUrn,
    );
    await putImageBinary(uploadUrl, cfg.accessToken!, bytes, mimeType);
    return { localPath, imageUrn, ok: true };
  } catch (err) {
    return {
      localPath,
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

function buildPostPayload(args: {
  authorUrn: string;
  commentary: string;
  mode: PublishManifest["mode"];
  uploaded: Array<{ imageUrn: string; altText?: string }>;
  altFallback: string;
}): Record<string, unknown> {
  const base: Record<string, unknown> = {
    author: args.authorUrn,
    commentary: args.commentary,
    visibility: "PUBLIC",
    distribution: {
      feedDistribution: "MAIN_FEED",
      targetEntities: [],
      thirdPartyDistributionChannels: [],
    },
    lifecycleState: "PUBLISHED",
    isReshareDisabledByAuthor: false,
  };

  if (args.mode === "text_only" || args.uploaded.length === 0) {
    return base;
  }

  if (args.mode === "single_image" || args.uploaded.length === 1) {
    const first = args.uploaded[0]!;
    return {
      ...base,
      content: {
        media: {
          id: first.imageUrn,
          altText: first.altText || args.altFallback,
          title: args.altFallback.slice(0, 80),
        },
      },
    };
  }

  return {
    ...base,
    content: {
      multiImage: {
        images: args.uploaded.map((u) => ({
          id: u.imageUrn,
          altText: u.altText || args.altFallback,
        })),
      },
    },
  };
}

async function createPost(
  cfg: LinkedInConfig,
  version: string,
  payload: Record<string, unknown>,
): Promise<string> {
  const res = await fetch(`${LINKEDIN_API}/rest/posts`, {
    method: "POST",
    headers: restHeaders(cfg.accessToken!, version, {
      "Content-Type": "application/json",
    }),
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new LinkedInPublishError(
      `Posts create failed (${res.status}): ${
        (body as { message?: string }).message ?? res.statusText
      }`,
      "CREATE_FAILED",
      body,
    );
  }

  const postId =
    res.headers.get("x-restli-id") ||
    res.headers.get("X-RestLi-Id") ||
    (() => {
      const loc = res.headers.get("location") || res.headers.get("Location");
      if (!loc) return null;
      const parts = loc.split("/");
      return parts[parts.length - 1] || null;
    })();

  if (!postId) {
    throw new LinkedInPublishError(
      "Post created but response missing x-restli-id header",
      "CREATE_FAILED",
    );
  }
  return postId;
}

/**
 * Publish a LinkedIn static package + local image files.
 * Refuses unless `publish: true` and (dry-run OR access token + author URN).
 */
function withAliases(result: LinkedInPublishResult): LinkedInPublishResult {
  return {
    ...result,
    id: result.linkedin_post_id,
    url: result.linkedin_post_url,
    postUrl: result.linkedin_post_url,
    message: result.error,
  };
}

export async function publishToLinkedIn(
  args: PublishToLinkedInArgs,
): Promise<LinkedInPublishResult> {
  // Safety: require explicit publish:true (pipelineExtras always sets this).
  if (args.publish !== true) {
    throw new LinkedInPublishError(
      "Publish refused: pass publish: true to enable LinkedIn posting.",
      "NOT_ENABLED",
    );
  }

  const envCfg = getLinkedInConfig({
    accessToken: args.accessToken,
    authorUrn: args.authorUrn,
    dryRun: args.linkedinDryRun,
    apiVersion: args.linkedinVersion,
  });

  const dryRun = envCfg.dryRun;
  const version = envCfg.apiVersion || DEFAULT_LINKEDIN_VERSION;

  if (!dryRun && (!envCfg.accessToken || !envCfg.authorUrn)) {
    const missing: string[] = [];
    if (!envCfg.accessToken) {
      missing.push("paste LINKEDIN_ACCESS_TOKEN in .env");
    }
    if (!envCfg.authorUrn) {
      missing.push(
        "set LINKEDIN_AUTHOR_URN (e.g. urn:li:organization:120904548)",
      );
    }
    throw new LinkedInPublishError(
      `Publish refused: ${missing.join("; ")}. See LINKEDIN_TOKEN_SETUP.md.`,
      "MISSING_CREDENTIALS",
    );
  }

  const authorUrn =
    envCfg.authorUrn || "urn:li:person:DRY_RUN_AUTHOR";
  if (!dryRun) validateAuthorUrn(authorUrn);

  const pkg = args.package ?? args.pkg;
  if (!pkg) {
    throw new LinkedInPublishError(
      "Publish refused: package is required.",
      "NOT_ENABLED",
    );
  }

  const commentary = buildCommentary(pkg);
  const altFallbackEarly =
    pkg.visualBrief?.altText || pkg.hook || "Beta Works LinkedIn image";
  const images = normalizePublishImages(
    args.images ?? args.generatedImages ?? [],
    altFallbackEarly,
  );
  const selection = selectImagesForPost(images);
  const altFallback = altFallbackEarly;

  if (selection.mode === "text_only" || selection.toUpload.length === 0) {
    throw new LinkedInPublishError(
      "REFUSING LinkedIn publish without images: generate PNG media first. Text-only posts are blocked.",
      "NOT_ENABLED",
      { imagesProvided: images.length },
    );
  }

  const upload_results: ImageUploadResult[] = [];

  if (dryRun) {
    for (const img of selection.toUpload) {
      upload_results.push({
        localPath: img.path,
        imageUrn: `urn:li:image:dry-run-${path.basename(img.path)}`,
        ok: true,
        dryRun: true,
      });
    }
    for (const s of selection.skipped) {
      upload_results.push({
        localPath: s.path,
        ok: false,
        skipped: true,
        skipReason: s.reason,
        dryRun: true,
      });
    }

    const uploaded = upload_results
      .filter((u) => u.ok && u.imageUrn)
      .map((u, i) => ({
        imageUrn: u.imageUrn!,
        altText: selection.toUpload[i]?.altText,
      }));

    const effectiveMode =
      uploaded.length === 0
        ? "text_only"
        : uploaded.length === 1
          ? "single_image"
          : "multi_image";

    const requestPayload = buildPostPayload({
      authorUrn,
      commentary,
      mode: effectiveMode,
      uploaded,
      altFallback,
    });

    const fakeId = `urn:li:share:dry-run-${Date.now()}`;
    const fakeUrl = postUrlFromId(fakeId);

    // stderr so CLI JSON on stdout stays machine-parseable
    console.error("[LinkedInPublisher] DRY RUN — would POST /rest/posts with:");
    console.error(JSON.stringify(requestPayload, null, 2));

    return withAliases({
      ok: true,
      dryRun: true,
      linkedin_post_id: fakeId,
      linkedin_post_url: fakeUrl,
      upload_results,
      manifest: {
        mode: effectiveMode,
        imagesProvided: images.length,
        imagesUploaded: uploaded.length,
        imagesSkipped: selection.skipped,
        notes: [
          ...selection.notes,
          "LINKEDIN_DRY_RUN — no network calls; fake post id/url returned.",
        ],
        authorUrn,
        commentaryPreview: commentary.slice(0, 280),
      },
      agentRan: "LinkedInPublisher",
      requestPayload,
    });
  }

  // Live upload
  for (const img of selection.toUpload) {
    const result = await uploadOneImage(envCfg, version, authorUrn, img);
    upload_results.push(result);
  }
  for (const s of selection.skipped) {
    upload_results.push({
      localPath: s.path,
      ok: false,
      skipped: true,
      skipReason: s.reason,
    });
  }

  const uploadedOk = upload_results.filter((u) => u.ok && u.imageUrn);
  if (selection.toUpload.length > 0 && uploadedOk.length === 0) {
    throw new LinkedInPublishError(
      "All image uploads failed — aborting post create.",
      "UPLOAD_FAILED",
      upload_results,
    );
  }

  // If multi intended but only one uploaded successfully, fall back to single.
  let mode: PublishManifest["mode"] = selection.mode;
  const notes = [...selection.notes];
  if (mode === "multi_image" && uploadedOk.length === 1) {
    mode = "single_image";
    notes.push(
      "Only one image uploaded successfully — fell back to single-image post.",
    );
  }
  if (uploadedOk.length === 0) {
    throw new LinkedInPublishError(
      "REFUSING LinkedIn publish without uploaded images — text-only posts are blocked.",
      "UPLOAD_FAILED",
      upload_results,
    );
  }
  if (uploadedOk.length === 1) mode = "single_image";
  if (uploadedOk.length >= 2) mode = "multi_image";

  const uploaded = uploadedOk.map((u) => {
    const match = selection.toUpload.find((i) => i.path === u.localPath);
    return { imageUrn: u.imageUrn!, altText: match?.altText };
  });

  const requestPayload = buildPostPayload({
    authorUrn,
    commentary,
    mode,
    uploaded,
    altFallback,
  });

  try {
    const postId = await createPost(envCfg, version, requestPayload);
    return withAliases({
      ok: true,
      dryRun: false,
      linkedin_post_id: postId,
      linkedin_post_url: postUrlFromId(postId),
      upload_results,
      manifest: {
        mode,
        imagesProvided: images.length,
        imagesUploaded: uploaded.length,
        imagesSkipped: selection.skipped,
        notes,
        authorUrn,
        commentaryPreview: commentary.slice(0, 280),
      },
      agentRan: "LinkedInPublisher",
      requestPayload,
    });
  } catch (err) {
    if (err instanceof LinkedInPublishError) {
      return withAliases({
        ok: false,
        dryRun: false,
        linkedin_post_id: null,
        linkedin_post_url: null,
        upload_results,
        manifest: {
          mode,
          imagesProvided: images.length,
          imagesUploaded: uploaded.length,
          imagesSkipped: selection.skipped,
          notes,
          authorUrn,
          commentaryPreview: commentary.slice(0, 280),
        },
        agentRan: "LinkedInPublisher",
        error: err.message,
        requestPayload,
      });
    }
    throw err;
  }
}

/** Alias for pipelineExtras dynamic import. */
export const publishLinkedInPost = publishToLinkedIn;
