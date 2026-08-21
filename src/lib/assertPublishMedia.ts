/**
 * Hard gate: live LinkedIn / Ayrshare publishes must attach real PNG files.
 * Text-only posts are never allowed through the factory publish path.
 */

import { access, stat } from "node:fs/promises";
import path from "node:path";
import { PROJECT_ROOT } from "../config.js";

export const MISSING_PUBLISH_MEDIA_ERROR =
  "REFUSING live publish without images: need generated_images with real PNG files on disk that upload to mediaUrls. Text-only LinkedIn posts are blocked.";

export class MissingPublishMediaError extends Error {
  readonly code = "missing_publish_media";
  constructor(message = MISSING_PUBLISH_MEDIA_ERROR) {
    super(message);
    this.name = "MissingPublishMediaError";
  }
}

export interface PublishImageRef {
  path?: string;
  url?: string;
}

function resolveLocalPath(p: string): string {
  if (path.isAbsolute(p)) return p;
  const cleaned = p.replace(/^\.\//, "").replace(/^\//, "");
  return path.join(PROJECT_ROOT, cleaned);
}

/** True for public http(s) media already hosted elsewhere. */
export function isHttpMediaUrl(u: string): boolean {
  return u.startsWith("https://") || u.startsWith("http://");
}

/**
 * Resolve image refs → absolute PNG paths that exist on disk and are non-trivial.
 * Ignores bare http URLs (those are validated separately as mediaUrls).
 */
export async function resolveExistingPngPaths(
  images: PublishImageRef[],
): Promise<string[]> {
  const out: string[] = [];
  const seen = new Set<string>();

  for (const img of images) {
    const raw = img.path?.trim();
    if (!raw || isHttpMediaUrl(raw)) continue;
    const abs = resolveLocalPath(raw);
    if (seen.has(abs)) continue;
    seen.add(abs);

    try {
      await access(abs);
      const st = await stat(abs);
      const looksPng =
        abs.toLowerCase().endsWith(".png") ||
        (img.url ?? "").toLowerCase().includes(".png");
      // Layered sharp / mock PNGs are typically 10KB+; reject empty/tiny stubs.
      if (st.isFile() && st.size >= 800 && looksPng) {
        out.push(abs);
      }
    } catch {
      // missing file — skip
    }
  }

  return out;
}

/**
 * Assert we have at least one real local PNG (or already-public https URL)
 * before any live Ayrshare / LinkedIn network publish call.
 */
export async function assertPublishableMedia(args: {
  images: PublishImageRef[];
  /** When true (live AYRSHARE_DRY_RUN=0), throw if media is missing. */
  live: boolean;
  label?: string;
}): Promise<{
  localPngPaths: string[];
  httpUrls: string[];
}> {
  const localPngPaths = await resolveExistingPngPaths(args.images);
  const httpUrls = args.images
    .flatMap((img) => [img.url, img.path])
    .filter((u): u is string => Boolean(u && isHttpMediaUrl(u)));

  const total = localPngPaths.length + httpUrls.length;
  if (args.live && total < 1) {
    throw new MissingPublishMediaError(
      `${MISSING_PUBLISH_MEDIA_ERROR}${
        args.label ? ` (${args.label})` : ""
      }`,
    );
  }

  return { localPngPaths, httpUrls };
}
