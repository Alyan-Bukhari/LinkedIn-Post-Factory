/**
 * Burn-in the official Beta Works logo onto LinkedIn static PNGs.
 *
 * Canva generate-design is instructed to leave a quiet corner for the mark and
 * NOT redraw a fake logo. After export (or sharp base render), we composite
 * `brand/logo-beta-works.png` via sharp.
 */

import { access } from "node:fs/promises";
import path from "node:path";
import { PROJECT_ROOT } from "../../config.js";

export const OFFICIAL_LOGO_REL =
  "brand/logo-beta-works.png" as const;

export const OFFICIAL_LOGO_ABS = path.join(PROJECT_ROOT, OFFICIAL_LOGO_REL);

/** Corner placement for the quiet brand mark. */
export type LogoCorner = "bottom-right" | "top-right";

export interface LogoOverlayOptions {
  /** Absolute or project-relative path to the base PNG. */
  imagePath: string;
  /** Corner for the mark. Default bottom-right. */
  corner?: LogoCorner;
  /**
   * Logo width as a fraction of the shorter canvas edge.
   * Default ~0.14 (quiet corner mark, not a hero logo).
   */
  scale?: number;
  /** Padding from edges as a fraction of the shorter edge. Default ~0.04. */
  paddingRatio?: number;
  /** Write over the same path when true (default). */
  inPlace?: boolean;
}

export interface LogoOverlayResult {
  ok: boolean;
  path: string;
  logoPath: string;
  corner: LogoCorner;
  logoWidth: number;
  logoHeight: number;
  skipped?: boolean;
  reason?: string;
}

async function loadSharp(): Promise<typeof import("sharp") | null> {
  try {
    return await import("sharp");
  } catch {
    return null;
  }
}

async function fileExists(p: string): Promise<boolean> {
  try {
    await access(p);
    return true;
  } catch {
    return false;
  }
}

function resolvePath(p: string): string {
  if (path.isAbsolute(p)) return p;
  return path.join(PROJECT_ROOT, p.replace(/^\.\//, "").replace(/^\//, ""));
}

/**
 * Composite the official Beta Works logo onto a PNG.
 * Returns skipped result (ok:true, skipped) when logo/sharp unavailable so
 * the pipeline can continue without failing the whole job.
 */
export async function overlayOfficialLogo(
  opts: LogoOverlayOptions,
): Promise<LogoOverlayResult> {
  const corner = opts.corner ?? "bottom-right";
  const scale = opts.scale ?? 0.14;
  const paddingRatio = opts.paddingRatio ?? 0.04;
  const imageAbs = resolvePath(opts.imagePath);

  if (!(await fileExists(OFFICIAL_LOGO_ABS))) {
    return {
      ok: false,
      path: imageAbs,
      logoPath: OFFICIAL_LOGO_ABS,
      corner,
      logoWidth: 0,
      logoHeight: 0,
      skipped: true,
      reason: `Official logo missing at ${OFFICIAL_LOGO_REL}`,
    };
  }

  if (!(await fileExists(imageAbs))) {
    return {
      ok: false,
      path: imageAbs,
      logoPath: OFFICIAL_LOGO_ABS,
      corner,
      logoWidth: 0,
      logoHeight: 0,
      skipped: true,
      reason: `Base image missing: ${imageAbs}`,
    };
  }

  const sharpMod = await loadSharp();
  if (!sharpMod) {
    return {
      ok: false,
      path: imageAbs,
      logoPath: OFFICIAL_LOGO_ABS,
      corner,
      logoWidth: 0,
      logoHeight: 0,
      skipped: true,
      reason: "sharp unavailable — cannot composite logo",
    };
  }
  const sharp = sharpMod.default;

  const baseMeta = await sharp(imageAbs).metadata();
  const baseW = baseMeta.width ?? 1200;
  const baseH = baseMeta.height ?? 1200;
  const shortEdge = Math.min(baseW, baseH);
  const targetLogoW = Math.max(48, Math.round(shortEdge * scale));
  const pad = Math.max(16, Math.round(shortEdge * paddingRatio));

  const logoBuf = await sharp(OFFICIAL_LOGO_ABS)
    .resize({
      width: targetLogoW,
      withoutEnlargement: false,
      fit: "inside",
    })
    .png()
    .toBuffer();
  const logoMeta = await sharp(logoBuf).metadata();
  const logoW = logoMeta.width ?? targetLogoW;
  const logoH = logoMeta.height ?? Math.round(targetLogoW * 0.9);

  const left = Math.max(0, baseW - logoW - pad);
  const top =
    corner === "top-right"
      ? pad
      : Math.max(0, baseH - logoH - pad);

  const out = await sharp(imageAbs)
    .composite([{ input: logoBuf, left, top }])
    .png()
    .toBuffer();

  await sharp(out).png().toFile(imageAbs);

  return {
    ok: true,
    path: imageAbs,
    logoPath: OFFICIAL_LOGO_ABS,
    corner,
    logoWidth: logoW,
    logoHeight: logoH,
  };
}

/**
 * Apply official logo burn-in to every image path. Mutates files in place.
 */
export async function overlayOfficialLogoOnImages(
  imagePaths: string[],
  opts?: Omit<LogoOverlayOptions, "imagePath">,
): Promise<LogoOverlayResult[]> {
  const results: LogoOverlayResult[] = [];
  for (const p of imagePaths) {
    const r = await overlayOfficialLogo({ ...opts, imagePath: p });
    results.push(r);
    if (r.ok && !r.skipped) {
      console.info(
        `[images] Logo burn-in → ${path.basename(r.path)} (${r.corner}, ${r.logoWidth}×${r.logoHeight})`,
      );
    } else if (r.reason) {
      console.warn(`[images] Logo burn-in skipped: ${r.reason}`);
    }
  }
  return results;
}
