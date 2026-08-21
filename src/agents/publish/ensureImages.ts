/**
 * Resolve images for publish: prefer the image-agent orchestrator when present,
 * otherwise write minimal placeholder PNGs so dry-run publish pipelines work.
 */

import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { deflateSync } from "node:zlib";
import { PROJECT_ROOT } from "../../config.js";
import type { LinkedInStaticPostPackage } from "../../types.js";
import type { PublishImageInput } from "./linkedinPublisher.js";

export interface ImageBundle {
  images: PublishImageInput[];
  agentRan: string;
  source: "image_orchestrator" | "placeholder_fallback" | "provided";
  outputDir: string;
}

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i]!;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const typeBuf = Buffer.from(type, "ascii");
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

/** Solid charcoal PNG (1200×628) — no external deps. */
function solidPng(width = 1200, height = 628): Buffer {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const row = Buffer.alloc(1 + width * 3);
  row[0] = 0; // filter none
  for (let x = 0; x < width; x++) {
    const o = 1 + x * 3;
    row[o] = 0x12;
    row[o + 1] = 0x12;
    row[o + 2] = 0x12;
  }
  // Accent stripe (lime) near bottom
  const rows: Buffer[] = [];
  for (let y = 0; y < height; y++) {
    const r = Buffer.from(row);
    if (y > height - 24 && y < height - 8) {
      for (let x = 40; x < width - 40; x++) {
        const o = 1 + x * 3;
        r[o] = 0xd6;
        r[o + 1] = 0xff;
        r[o + 2] = 0x4b;
      }
    }
    rows.push(r);
  }
  const compressed = deflateSync(Buffer.concat(rows));
  return Buffer.concat([
    signature,
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", compressed),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

function plannedCount(pkg: LinkedInStaticPostPackage): number {
  if (pkg.postType === "carousel_static") {
    return Math.max(2, Math.min(12, pkg.carouselSlides?.length ?? 4));
  }
  if (pkg.postType === "before_after_static") return 2;
  if (pkg.media?.format === "multi_image") {
    return Math.max(2, pkg.carouselSlides?.length ?? 2);
  }
  // Always at least one PNG — text_only still gets a branded feed graphic.
  return 1;
}

async function writePlaceholders(
  pkg: LinkedInStaticPostPackage,
): Promise<ImageBundle> {
  const stamp = createHash("sha1")
    .update(`${pkg.postType}:${pkg.topic}:${Date.now()}`)
    .digest("hex")
    .slice(0, 10);
  const outputDir = path.join(PROJECT_ROOT, "output", "images", stamp);
  await mkdir(outputDir, { recursive: true });

  const count = plannedCount(pkg);
  const images: PublishImageInput[] = [];
  const png = solidPng();

  for (let i = 0; i < count; i++) {
    const file = path.join(outputDir, `slide-${i + 1}.png`);
    await writeFile(file, png);
    const slide = pkg.carouselSlides?.[i];
    images.push({
      path: file,
      slideNumber: i + 1,
      mimeType: "image/png",
      altText:
        slide?.headline ||
        pkg.visualBrief?.altText ||
        `${pkg.hook} — image ${i + 1}`,
    });
  }

  return {
    images,
    agentRan: "PlaceholderImageFallback",
    source: "placeholder_fallback",
    outputDir,
  };
}

async function tryImageOrchestrator(
  pkg: LinkedInStaticPostPackage,
  dryRun?: boolean,
): Promise<ImageBundle | null> {
  try {
    const { runImageOrchestrator } = await import("../images/imageOrchestrator.js");
    const { loadAllData } = await import("../../loaders/dataLoader.js");
    const { getConfig } = await import("../../config.js");
    const cfg = getConfig({ dryRun });
    const data = await loadAllData(cfg.dataDir);
    const result = await runImageOrchestrator({
      pkg,
      brief: data.brief,
      dryRun: Boolean(dryRun),
    });

    const images: PublishImageInput[] = (result.generated_images ?? []).map(
      (img) => ({
        path: img.path,
        altText: pkg.visualBrief?.altText,
        mimeType: "image/png",
        slideNumber: img.slide_index,
      }),
    );

    if (!images.length) return null;

    return {
      images,
      agentRan: "ImageOrchestrator",
      source: "image_orchestrator",
      outputDir: result.outputDir,
    };
  } catch {
    return null;
  }
}

/**
 * Ensure we have local image files for a package.
 * Uses provided images if any; else image orchestrator; else placeholders.
 */
export async function ensureImagesForPublish(args: {
  package: LinkedInStaticPostPackage;
  images?: PublishImageInput[];
  dryRun?: boolean;
  forceGenerate?: boolean;
}): Promise<ImageBundle> {
  if (args.images?.length && !args.forceGenerate) {
    return {
      images: args.images,
      agentRan: "provided",
      source: "provided",
      outputDir: path.dirname(args.images[0]!.path),
    };
  }

  const fromAgents = await tryImageOrchestrator(args.package, args.dryRun);
  if (fromAgents && fromAgents.images.length > 0) return fromAgents;

  return writePlaceholders(args.package);
}
