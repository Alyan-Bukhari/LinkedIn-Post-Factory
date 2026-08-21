/**
 * LinkedIn-friendly output dimensions.
 *
 * Choice:
 * - Prefer **1200×1200** (square) for multi-image posts and carousels — LinkedIn
 *   multi-photo and document-style feeds render square cleanly, and one size
 *   keeps the carousel set consistent.
 * - Use **1200×627** (≈1.91:1) for a single landscape feed image when the
 *   package media spec explicitly asks for landscape / link-preview ratio.
 *
 * OpenAI DALL·E / gpt-image sizes are remapped then resized to these targets.
 */

export const LINKEDIN_SQUARE = { width: 1200, height: 1200 } as const;
export const LINKEDIN_LANDSCAPE = { width: 1200, height: 627 } as const;

export type ImageDimensions = { width: number; height: number };

export type AspectMode = "square" | "landscape";

export function parseRecommendedSize(
  recommendedSizePx?: string,
): ImageDimensions | null {
  if (!recommendedSizePx) return null;
  const m = recommendedSizePx.match(/(\d+)\s*[x×]\s*(\d+)/i);
  if (!m) return null;
  const width = Number(m[1]);
  const height = Number(m[2]);
  if (!Number.isFinite(width) || !Number.isFinite(height)) return null;
  return { width, height };
}

export function resolveAspectMode(opts: {
  multiImage: boolean;
  recommendedSizePx?: string;
  aspectRatio?: string;
}): AspectMode {
  if (opts.multiImage) return "square";

  const size = parseRecommendedSize(opts.recommendedSizePx);
  if (size && size.width > size.height * 1.2) return "landscape";

  const ratio = (opts.aspectRatio ?? "").toLowerCase();
  if (
    ratio.includes("1.91") ||
    ratio.includes("16:9") ||
    ratio.includes("landscape")
  ) {
    return "landscape";
  }

  return "square";
}

export function dimensionsForMode(mode: AspectMode): ImageDimensions {
  return mode === "landscape" ? { ...LINKEDIN_LANDSCAPE } : { ...LINKEDIN_SQUARE };
}

/** Nearest OpenAI Images API size for generation before resize. */
export function openaiApiSize(mode: AspectMode): "1024x1024" | "1792x1024" {
  return mode === "landscape" ? "1792x1024" : "1024x1024";
}
