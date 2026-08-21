import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { getConfig, PROJECT_ROOT } from "../../config.js";
import { loadAllData } from "../../loaders/dataLoader.js";
import {
  IMAGE_ORCHESTRATOR_AGENT,
  imageAgentNameFor,
} from "../../lib/imagePlan.js";
import type {
  BrandBrief,
  GeneratedImage,
  LinkedInStaticPostPackage,
  PostType,
} from "../../types.js";
import {
  buildCanvaPrompt,
  writeCanvaDesignBrief,
  type CanvaDesignMeta,
} from "./canvaImageAgent.js";
import { CanvaMcpClient } from "./canvaMcpClient.js";
import { runCarouselImageAgent } from "./carouselImageAgent.js";
import {
  dimensionsForMode,
  resolveAspectMode,
  type AspectMode,
} from "./dimensions.js";
import { IMAGE_PROMPT_MAX_LOOPS } from "./imageCritic.js";
import { planImageJobs } from "./promptBuilder.js";
import { runSingleImageAgent } from "./singleImageAgent.js";
import { overlayOfficialLogo } from "./logoOverlay.js";
import { copyFile, rename } from "node:fs/promises";

export interface ImageManifest {
  jobId: string;
  postType: PostType;
  topic: string;
  /** Same canonical fields that drove copy + image prompts. */
  generated_fields?: LinkedInStaticPostPackage["generated_fields"];
  aspectMode: AspectMode;
  dimensions: { width: number; height: number };
  provider: string;
  model?: string;
  dryRun: boolean;
  /** Documented dimension choice for operators. */
  dimensionRationale: string;
  canvaBriefPath?: string;
  canvaDesign?: CanvaDesignMeta;
  images: Array<{
    file: string;
    path: string;
    url?: string;
    width: number;
    height: number;
    role: string;
    slide_index?: number;
    prompt: string;
  }>;
  generatedAt: string;
}

export interface ImageOrchestratorResult {
  generated_images: GeneratedImage[];
  manifest: ImageManifest;
  jobId: string;
  outputDir: string;
  canvaDesign?: CanvaDesignMeta;
}

function decideImageCount(pkg: LinkedInStaticPostPackage): {
  count: number;
  mode: "none" | "single" | "carousel" | "before_after";
} {
  // Never emit zero images — factory publish path must always have PNG media.
  // Specialists that mark text_only still get a single branded feed graphic.
  if (pkg.media.format === "text_only") {
    return { count: 1, mode: "single" };
  }

  if (pkg.postType === "carousel_static") {
    const n = Math.max(1, pkg.carouselSlides?.length ?? 1);
    return { count: n, mode: "carousel" };
  }

  if (pkg.postType === "before_after_static") {
    return { count: 2, mode: "before_after" };
  }

  // Process / field guide packages may ship as multi-slide documents
  if (
    (pkg.media.format === "carousel_pdf" || pkg.media.format === "multi_image") &&
    (pkg.carouselSlides?.length ?? 0) >= 2
  ) {
    return { count: pkg.carouselSlides!.length, mode: "carousel" };
  }

  return { count: 1, mode: "single" };
}

function dimensionRationale(aspectMode: AspectMode, multi: boolean): string {
  if (multi) {
    return "Square 1200×1200 preferred for multi-image / carousel sets so every slide shares one LinkedIn-friendly crop.";
  }
  if (aspectMode === "landscape") {
    return "Landscape 1200×627 chosen because media spec requested a wide / link-preview ratio for a single image.";
  }
  return "Square 1200×1200 default for single LinkedIn static images (feed-safe, consistent with brand carousel system).";
}

/**
 * Decides how many images to produce, builds prompts (with optional critic loop),
 * writes PNGs + manifest under `output/images/<jobId>/`.
 */
export async function runImageOrchestrator(opts: {
  pkg: LinkedInStaticPostPackage;
  brief: BrandBrief;
  dryRun: boolean;
  jobId?: string;
  critiquePrompts?: boolean;
}): Promise<ImageOrchestratorResult> {
  const cfg = getConfig({ dryRun: opts.dryRun });
  const jobId =
    opts.jobId ??
    `${new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19)}_${randomUUID().slice(0, 8)}`;

  const plan = decideImageCount(opts.pkg);
  const jobs = planImageJobs(opts.pkg).slice(0, plan.count || 0);

  const multiImage = plan.mode === "carousel" || plan.mode === "before_after";
  const aspectMode = resolveAspectMode({
    multiImage,
    recommendedSizePx: opts.pkg.media.recommendedSizePx,
    aspectRatio: opts.pkg.media.aspectRatio,
  });
  const dimensions = dimensionsForMode(aspectMode);

  const outputDir = path.join(cfg.imagesOutputDir, jobId);
  await mkdir(outputDir, { recursive: true });

  if (jobs.length === 0) {
    const manifest: ImageManifest = {
      jobId,
      postType: opts.pkg.postType,
      topic: opts.pkg.topic,
      generated_fields: opts.pkg.generated_fields,
      aspectMode,
      dimensions,
      provider: cfg.imageProvider,
      dryRun: opts.dryRun,
      dimensionRationale: "No images — text_only or empty plan.",
      images: [],
      generatedAt: new Date().toISOString(),
    };
    await writeFile(
      path.join(outputDir, "manifest.json"),
      JSON.stringify(manifest, null, 2),
      "utf8",
    );
    return { generated_images: [], manifest, jobId, outputDir };
  }

  let generated_images: GeneratedImage[];
  if (plan.mode === "carousel") {
    generated_images = await runCarouselImageAgent({
      pkg: opts.pkg,
      brief: opts.brief,
      jobs,
      jobId,
      aspectMode,
      dryRun: opts.dryRun,
      critiquePrompts: opts.critiquePrompts,
    });
  } else if (plan.mode === "before_after") {
    // Two distinct frames via carousel agent path (sequential)
    generated_images = await runCarouselImageAgent({
      pkg: opts.pkg,
      brief: opts.brief,
      jobs,
      jobId,
      aspectMode,
      dryRun: opts.dryRun,
      critiquePrompts: opts.critiquePrompts,
    });
  } else {
    const one = await runSingleImageAgent({
      pkg: opts.pkg,
      brief: opts.brief,
      job: jobs[0]!,
      jobId,
      aspectMode,
      dryRun: opts.dryRun,
      critiquePrompts: opts.critiquePrompts,
    });
    generated_images = [one];
  }

  // Always emit a Canva design brief + Cursor canvaPrompt(s).
  const { briefPath, brief: canvaBrief, canvaDesign: briefMeta } =
    await writeCanvaDesignBrief({
      outputDir,
      jobId,
      pkg: opts.pkg,
      brief: opts.brief,
      jobs,
      aspectMode,
      dimensions,
    });
  let canvaDesign: CanvaDesignMeta = briefMeta;
  const usingCanva = cfg.imageProvider === "canva";

  // IMAGE_PROVIDER=canva → try Node Canva MCP with Cursor-written prompts.
  // Skip live Canva when dry-run (keep layered placeholders + brief).
  if (usingCanva && !opts.dryRun) {
    const client = new CanvaMcpClient();
    try {
      await client.connect();
      const designType =
        canvaBrief.mcpToolArgs["generate-design"].design_type;
      const liveImages: GeneratedImage[] = [];
      const collectedExportUrls: string[] = [];

      for (let i = 0; i < jobs.length; i++) {
        const job = jobs[i]!;
        const canvaPrompt =
          canvaBrief.jobs[i]?.canvaPrompt ??
          buildCanvaPrompt({
            pkg: opts.pkg,
            brief: opts.brief,
            job,
            dimensions,
          });
        const filePrefix = String(job.index).padStart(2, "0");
        console.info(
          `[images] Canva MCP generate-design for ${filePrefix}.png (prompt ${canvaPrompt.length} chars)`,
        );
        const pipe = await client.generateDesignAndExportPng({
          query: canvaPrompt,
          design_type: designType,
          outputDir,
          filePrefix: `${filePrefix}-canva`,
          width: dimensions.width,
          height: dimensions.height,
          user_intent: `Beta Works LinkedIn ${job.role} graphic`,
        });

        if (!pipe.ok || !pipe.png_paths.length) {
          console.warn(
            `[images] Canva MCP failed for ${filePrefix}: ${pipe.error ?? "unknown"} — keeping layered PNG. Run: npx tsx scripts/run-canva-mcp-job.mts ${jobId}`,
          );
          canvaDesign = {
            ...canvaDesign,
            placeholderImages: true,
            mcpLive: false,
          };
          break;
        }

        const targetRel = path.join(
          "output",
          "images",
          jobId,
          `${filePrefix}.png`,
        );
        const targetAbs = path.join(PROJECT_ROOT, targetRel);
        const srcAbs = pipe.png_paths[0]!;
        try {
          await rename(srcAbs, targetAbs);
        } catch {
          await copyFile(srcAbs, targetAbs);
        }

        const exportUrl = pipe.export_urls.find((u) =>
          /^https:\/\//i.test(u),
        );
        if (exportUrl) collectedExportUrls.push(exportUrl);

        const prior = generated_images[i];
        liveImages.push({
          path: targetRel.replace(/\\/g, "/"),
          url: `/${targetRel.replace(/\\/g, "/")}`,
          ...(exportUrl ? { canvaExportUrl: exportUrl } : {}),
          width: prior?.width ?? dimensions.width,
          height: prior?.height ?? dimensions.height,
          role: prior?.role ?? (job.role as GeneratedImage["role"]),
          slide_index: prior?.slide_index ?? job.slide_index,
          prompt: canvaPrompt,
        });

        canvaDesign = {
          ...canvaDesign,
          mcpLive: true,
          placeholderImages: false,
          designId: pipe.design_id,
          designUrl: pipe.design_url,
          candidateId: pipe.candidate_id,
          canvaJobId: pipe.job_id,
          canvaPrompt,
          exportUrls: [...collectedExportUrls],
        };
      }

      if (liveImages.length === jobs.length) {
        generated_images = liveImages;
        console.info(
          `[images] Canva MCP live exports: ${liveImages.length} PNG(s) → ${outputDir}`,
        );
      }
    } catch (err) {
      console.warn(
        `[images] Canva MCP client unavailable: ${(err as Error).message}. Layered PNGs + brief kept. Auth: Cursor MCP Canva OAuth or ~/.mcp-auth; retry via scripts/run-canva-mcp-job.mts ${jobId}`,
      );
      canvaDesign = { ...canvaDesign, placeholderImages: true, mcpLive: false };
    } finally {
      await client.close();
    }
  } else {
    console.info(
      `[images] Canva design brief: ${briefPath}${
        usingCanva
          ? " (IMAGE_PROVIDER=canva — dry-run or deferred MCP)"
          : ""
      }`,
    );
  }

  // Burn-in official Beta Works logo on every generated PNG (after Canva/sharp).
  for (let i = 0; i < generated_images.length; i++) {
    const img = generated_images[i]!;
    const abs = path.isAbsolute(img.path)
      ? img.path
      : path.join(PROJECT_ROOT, img.path);
    const overlay = await overlayOfficialLogo({
      imagePath: abs,
      corner: "bottom-right",
    });
    if (overlay.ok && !overlay.skipped) {
      generated_images[i] = {
        ...img,
        logoOverlayApplied: true,
      };
    }
  }

  const manifest: ImageManifest = {
    jobId,
    postType: opts.pkg.postType,
    topic: opts.pkg.topic,
    generated_fields: opts.pkg.generated_fields,
    aspectMode,
    dimensions,
    provider: usingCanva
      ? canvaDesign.mcpLive
        ? "canva"
        : "canva"
      : opts.dryRun
        ? "mock"
        : cfg.imageProvider,
    model: usingCanva
      ? canvaDesign.mcpLive
        ? "canva-mcp"
        : "canva-mcp-brief+layered"
      : opts.dryRun
        ? "sharp-placeholder"
        : cfg.openaiImageModel,
    dryRun: opts.dryRun,
    dimensionRationale: dimensionRationale(aspectMode, multiImage),
    canvaBriefPath: briefPath,
    canvaDesign,
    images: generated_images.map((img) => ({
      file: path.basename(img.path),
      path: img.path,
      url: img.url,
      width: img.width,
      height: img.height,
      role: img.role,
      slide_index: img.slide_index,
      prompt: img.prompt,
    })),
    generatedAt: new Date().toISOString(),
  };

  await writeFile(
    path.join(outputDir, "manifest.json"),
    JSON.stringify(manifest, null, 2),
    "utf8",
  );

  return { generated_images, manifest, jobId, outputDir, canvaDesign };
}

/** How many images the orchestrator will emit for a package (preflight). */
export function plannedImageCount(pkg: LinkedInStaticPostPackage): number {
  return decideImageCount(pkg).count;
}

export interface GenerateImagesForPackageArgs {
  package?: LinkedInStaticPostPackage;
  pkg?: LinkedInStaticPostPackage;
  postType?: PostType;
  topic?: string;
  dryRun?: boolean;
  brief?: BrandBrief;
  critiquePrompts?: boolean;
}

/**
 * Adapter used by `pipelineExtras` / publish `ensureImages` / UI.
 * Loads brand brief when not provided; returns `images` + `generated_images`.
 */
export async function generateImagesForPackage(
  args: GenerateImagesForPackageArgs,
): Promise<{
  images: Array<{
    path: string;
    url?: string;
    filePath: string;
    altText?: string;
    mimeType: "image/png";
    slideNumber?: number;
    slideIndex?: number;
    width: number;
    height: number;
    role: string;
    prompt: string;
  }>;
  generated_images: GeneratedImage[];
  generatedImages: GeneratedImage[];
  manifest: ImageManifest;
  jobId: string;
  outputDir: string;
  canvaDesign?: CanvaDesignMeta;
  loopsRun: number;
  imageLoopsRun: number;
  agentName: string;
  agentRan: string;
  mock: boolean;
}> {
  const pkg = args.package ?? args.pkg;
  if (!pkg) {
    throw new Error("generateImagesForPackage requires package/pkg");
  }

  const cfg = getConfig({ dryRun: args.dryRun });
  const brief =
    args.brief ?? (await loadAllData(cfg.dataDir)).brief;

  const result = await runImageOrchestrator({
    pkg,
    brief,
    dryRun: args.dryRun ?? cfg.dryRun,
    critiquePrompts: args.critiquePrompts ?? true,
  });

  const images = result.generated_images.map((img) => ({
    path: img.path,
    url: img.url,
    filePath: path.join(PROJECT_ROOT, img.path),
    slideNumber: img.slide_index,
    slideIndex: img.slide_index,
    altText: pkg.visualBrief.altText,
    mimeType: "image/png" as const,
    width: img.width,
    height: img.height,
    role: img.role,
    prompt: img.prompt,
  }));

  return {
    images,
    generated_images: result.generated_images,
    generatedImages: result.generated_images,
    manifest: result.manifest,
    jobId: result.jobId,
    outputDir: result.outputDir,
    canvaDesign: result.canvaDesign,
    loopsRun: IMAGE_PROMPT_MAX_LOOPS,
    imageLoopsRun: IMAGE_PROMPT_MAX_LOOPS,
    agentName: `${IMAGE_ORCHESTRATOR_AGENT} → ${imageAgentNameFor(pkg.postType)}`,
    agentRan: IMAGE_ORCHESTRATOR_AGENT,
    mock:
      Boolean(args.dryRun ?? cfg.dryRun) ||
      cfg.imageProvider === "mock" ||
      (cfg.imageProvider === "canva" && !result.canvaDesign?.mcpLive),
  };
}

/** Alias for pipelineExtras / ensureImages discovery. */
export const orchestrateImages = generateImagesForPackage;
/** Alias for pipelineExtras / ensureImages discovery. */
export const generateImages = generateImagesForPackage;
