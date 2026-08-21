/**
 * Canva image path — Cursor crafts canvaPrompt; Node CanvaMcpClient (or Agent script)
 * runs generate-design → create-design-from-candidate → export-design → PNG.
 *
 * When IMAGE_PROVIDER=canva:
 * - Build a Cursor-written canvaPrompt per slide (brand + headline + design direction)
 * - Prefer CanvaMcpClient from Express; on OAuth failure fall back to layered sharp PNGs
 *   + canva-design-brief.json for `scripts/run-canva-mcp-job.mts` / Cursor Agent
 */

import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import type {
  BrandBrief,
  LinkedInStaticPostPackage,
} from "../../types.js";
import type { AspectMode, ImageDimensions } from "./dimensions.js";
import {
  buildImagePrompt,
  type ImagePromptJob,
} from "./promptBuilder.js";
import { canvaVisualDnaBlock } from "./visualDirection.js";

export const CANVA_IMAGE_AGENT = "CanvaImageAgent (brief + MCP)";

/** Closest Canva MCP design_type values (no linkedin_post enum). */
export type CanvaDesignType =
  | "instagram_post"
  | "facebook_post"
  | "twitter_post"
  | "poster";

export interface CanvaMcpGenerateArgs {
  query: string;
  design_type: CanvaDesignType;
  user_intent: string;
  brand_kit_id?: string;
}

export interface CanvaMcpExportArgs {
  /** Fill after create-design-from-candidate — design IDs start with "D". */
  design_id: string;
  format: {
    type: "png";
    width: number;
    height: number;
    export_quality: "regular" | "pro";
    lossless?: boolean;
  };
  user_intent: string;
}

export interface CanvaMcpToolBundle {
  /** Call first via user-Canva MCP. */
  "generate-design": CanvaMcpGenerateArgs;
  /**
   * After generate-design returns candidates, pick one and call with
   * job_id + candidate_id from that response.
   */
  "create-design-from-candidate": {
    job_id: "<from generate-design response>";
    candidate_id: "<preferred candidate id>";
    user_intent: string;
  };
  /** Always call get-export-formats before export-design. */
  "get-export-formats": {
    design_id: "<DESIGN_ID_AFTER_CREATE>";
    user_intent: string;
  };
  "export-design": CanvaMcpExportArgs;
}

export interface CanvaDesignBrief {
  provider: "canva_mcp";
  note: string;
  workflow: string;
  linkedIn: {
    aspectMode: AspectMode;
    recommendedPx: string;
    formatHint: string;
  };
  brand: {
    name: string;
    primaryBg?: string;
    accent?: string;
    text?: string;
    voice?: string;
  };
  post: {
    postType: string;
    topic: string;
    hook: string;
    captionPreview: string;
    cta?: string;
    hashtags: string[];
    visualBrief: LinkedInStaticPostPackage["visualBrief"];
    slides?: LinkedInStaticPostPackage["carouselSlides"];
  };
  jobs: Array<{
    role: string;
    slide_index?: number;
    prompt: string;
    /** Cursor-written Canva generate-design query for this slide. */
    canvaPrompt: string;
    suggestedCanvaPrompt: string;
  }>;
  /** Ready-to-paste MCP tool arguments for Cursor Agent (user-Canva). */
  mcpToolArgs: CanvaMcpToolBundle;
  mcpChecklist: string[];
  cursorPrompt: string;
  /** Primary canvaPrompt (slide 0 / single). */
  canvaPrompt: string;
  rest?: {
    attempted: boolean;
    reason: string;
  };
}

export interface CanvaDesignMeta {
  provider: "canva_mcp";
  briefPath: string;
  briefUrl: string;
  jobId: string;
  cursorPrompt: string;
  /** Primary Cursor-written prompt passed to generate-design.query */
  canvaPrompt: string;
  mcpToolArgs: CanvaMcpToolBundle;
  mcpChecklist: string[];
  designType: CanvaDesignType;
  placeholderImages: boolean;
  restAttempted: boolean;
  /** Set when Node CanvaMcpClient produced real exports. */
  mcpLive?: boolean;
  designId?: string;
  designUrl?: string;
  candidateId?: string;
  canvaJobId?: string;
  /**
   * Canva `export-design` HTTPS download URLs (short-lived).
   * Ayrshare Free/Basic often cannot `/api/media/upload` local PNGs — use these as `mediaUrls`.
   */
  exportUrls?: string[];
}

function pickDesignType(aspectMode: AspectMode): CanvaDesignType {
  // instagram_post is portrait 4:5; facebook_post / poster closer for square feed.
  if (aspectMode === "landscape") return "facebook_post";
  return "instagram_post";
}

/**
 * Cursor-crafted Canva design prompt for one slide/frame.
 * This string is what we pass to Canva `generate-design` as `query` — not a placeholder.
 */
export function buildCanvaPrompt(opts: {
  pkg: LinkedInStaticPostPackage;
  brief: BrandBrief;
  job: ImagePromptJob;
  dimensions: ImageDimensions;
}): string {
  const { pkg, brief, job, dimensions } = opts;
  const bg = brief.visualCues?.primaryBg ?? "#050A14";
  const text = brief.visualCues?.text ?? "#FFFFFF";
  const slideLabel =
    job.slide_index != null ? `Slide ${job.slide_index} — ` : "";
  const headline =
    job.headlineHint?.trim() ||
    pkg.carouselSlides?.find((s) => s.slideNumber === job.slide_index)
      ?.headline ||
    pkg.hook;
  const slideBody =
    job.bodyHint?.trim() ||
    pkg.carouselSlides?.find((s) => s.slideNumber === job.slide_index)?.body ||
    "";
  const slideVisual =
    pkg.carouselSlides?.find((s) => s.slideNumber === job.slide_index)
      ?.visualNote ?? pkg.visualBrief.composition;

  return [
    `Create a professional LinkedIn feed graphic (${dimensions.width}×${dimensions.height}) for ${brief.brand.name} (senior digital product studio — not Betaworks VC).`,
    `${slideLabel}Role: ${job.role}.`,
    `Headline on image (exact, bold white ALL-CAPS, top-left — from THIS post, never "Before/After" placeholders): "${headline.slice(0, 90).toUpperCase()}"`,
    slideBody
      ? `Supporting line (cool-blue, bottom-left — from caption): ${slideBody.slice(0, 160)}`
      : `Supporting line (cool-blue): derive one concrete line from the caption about ${pkg.topic.slice(0, 80)}`,
    `Illustrate the CAPTION idea visually (not a blank text card). Hook: "${pkg.hook.slice(0, 140)}"`,
    `Design direction: ${pkg.visualBrief.concept}`,
    `Composition: ${slideVisual}`,
    `Typography: ${pkg.visualBrief.typography}`,
    `Color direction: ${pkg.visualBrief.colorDirection}`,
    // canvaVisualDnaBlock already includes canvaLogoUsageBlock()
    canvaVisualDnaBlock({ primaryBg: bg, text }),
    `Must include: ${(pkg.visualBrief.mustInclude ?? []).slice(0, 6).join("; ") || "clarity-from-chaos cyan beam; bold white ALL-CAPS headline; cool-blue support; clear corner for official Beta Works logo"}; atmospheric depth; caption-specific metaphor.`,
    `Avoid: ${(pkg.visualBrief.mustAvoid ?? []).slice(0, 6).join("; ") || "lime-on-black agency posters; generic Canva templates; stock handshakes; purple gradients; Betaworks VC confusion; fake/redrawn logos"}; flat solid backgrounds with only one text line; generic "Before — messy state" / "After — wired state" labels.`,
    `Topic context: ${pkg.topic}. CTA feel: ${pkg.cta?.inPost ?? "soft reply"}.`,
    `Voice: ${brief.brand.positioning ?? brief.voice?.tone?.join(", ") ?? "sharp, practical, operator-grade"}.`,
  ]
    .filter(Boolean)
    .join("\n");
}

function buildMcpToolArgs(opts: {
  pkg: LinkedInStaticPostPackage;
  brief: BrandBrief;
  query: string;
  designType: CanvaDesignType;
  dimensions: ImageDimensions;
}): CanvaMcpToolBundle {
  const { pkg, brief, query, designType, dimensions } = opts;
  const intent = `Create LinkedIn creative for ${brief.brand.name}: ${pkg.hook.slice(0, 120)}`;
  return {
    "generate-design": {
      query,
      design_type: designType,
      user_intent: intent.slice(0, 255),
    },
    "create-design-from-candidate": {
      job_id: "<from generate-design response>",
      candidate_id: "<preferred candidate id>",
      user_intent: "Commit preferred Canva candidate to an editable design",
    },
    "get-export-formats": {
      design_id: "<DESIGN_ID_AFTER_CREATE>",
      user_intent: "Confirm PNG export is supported before export-design",
    },
    "export-design": {
      design_id: "<DESIGN_ID_AFTER_CREATE>",
      format: {
        type: "png",
        width: dimensions.width,
        height: dimensions.height,
        export_quality: "regular",
        lossless: true,
      },
      user_intent: "Export LinkedIn PNG for Post Factory publish / download",
    },
  };
}

/**
 * Best-effort Canva Connect REST probe.
 * Full Autofill/Design generation needs app credentials + OAuth scopes;
 * without them we document the gap and continue with MCP brief + placeholders.
 */
export async function tryCanvaRestDesign(_opts: {
  query: string;
  dimensions: ImageDimensions;
}): Promise<{ attempted: boolean; reason: string; buffer?: Buffer }> {
  const token =
    process.env.CANVA_ACCESS_TOKEN?.trim() ||
    process.env.CANVA_API_KEY?.trim() ||
    process.env.CANVA_CLIENT_SECRET?.trim();
  if (!token) {
    return {
      attempted: false,
      reason:
        "No CANVA_ACCESS_TOKEN / CANVA_API_KEY — use Cursor Canva MCP (generate-design).",
    };
  }
  // Connect REST design-from-prompt is not a single public endpoint we can safely
  // call without a registered Canva app + design autofill setup. Refuse silently.
  return {
    attempted: true,
    reason:
      "CANVA_* present but Connect Autofill/Design API is not wired in this repo yet — use MCP brief.",
  };
}

/**
 * Build a Canva-oriented design brief from the post package + image jobs.
 */
export function buildCanvaDesignBrief(opts: {
  pkg: LinkedInStaticPostPackage;
  brief: BrandBrief;
  jobs: ImagePromptJob[];
  aspectMode: AspectMode;
  dimensions: ImageDimensions;
  rest?: { attempted: boolean; reason: string };
}): CanvaDesignBrief {
  const { pkg, brief, jobs, aspectMode, dimensions } = opts;
  const px = `${dimensions.width}x${dimensions.height}`;
  const designType = pickDesignType(aspectMode);

  const jobRows = jobs.map((job) => {
    const canvaPrompt = buildCanvaPrompt({ pkg, brief, job, dimensions });
    return {
      role: job.role,
      slide_index: job.slide_index,
      prompt: buildImagePrompt({ pkg, brief, job }),
      canvaPrompt,
      suggestedCanvaPrompt: canvaPrompt,
    };
  });

  const primaryQuery =
    jobRows[0]?.canvaPrompt ??
    buildCanvaPrompt({
      pkg,
      brief,
      job: { index: 0, role: "primary", headlineHint: pkg.hook },
      dimensions,
    });

  const mcpToolArgs = buildMcpToolArgs({
    pkg,
    brief,
    query: primaryQuery,
    designType,
    dimensions,
  });

  const cursorPrompt = [
    "Using Canva MCP (user-Canva), create a LinkedIn design from this Factory brief.",
    `1) Call generate-design with design_type=${designType} and mcpToolArgs["generate-design"].query (Cursor-written canvaPrompt — do not invent a weaker prompt)`,
    "2) Pick the best candidate → create-design-from-candidate",
    "3) get-export-formats → export-design as png (download immediately — signed URLs expire)",
    "4) Save PNG into output/images/<jobId>/ (overwrite 01.png etc.)",
    `Or run: npx tsx scripts/run-canva-mcp-job.mts <jobId>`,
    `Size target ${px} (${aspectMode}). Brand: ${brief.brand.name}.`,
    `Hook: ${pkg.hook}`,
  ].join("\n");

  return {
    provider: "canva_mcp",
    note:
      "Cursor crafts canvaPrompt → Canva MCP generate-design. Express tries Node mcp-remote first; if OAuth fails, run scripts/run-canva-mcp-job.mts or paste cursorPrompt into Agent chat.",
    workflow:
      "Cursor canvaPrompt → generate-design → create-design-from-candidate → get-export-formats → export-design(png)",
    linkedIn: {
      aspectMode,
      recommendedPx: px,
      formatHint: pkg.media.format,
    },
    brand: {
      name: brief.brand.name,
      primaryBg: brief.visualCues?.primaryBg,
      accent: brief.visualCues?.accent,
      text: brief.visualCues?.text,
      voice: brief.brand.positioning,
    },
    post: {
      postType: pkg.postType,
      topic: pkg.topic,
      hook: pkg.hook,
      captionPreview: pkg.caption.slice(0, 400),
      cta: pkg.cta?.inPost,
      hashtags: pkg.hashtags ?? [],
      visualBrief: pkg.visualBrief,
      slides: pkg.carouselSlides,
    },
    jobs: jobRows,
    mcpToolArgs,
    mcpChecklist: [
      "Cursor Settings → MCP → user-Canva connected (OAuth; mcp_auth if needsAuth)",
      `generate-design with Cursor canvaPrompt (design_type=${designType}; no linkedin_post enum)`,
      "create-design-from-candidate for the preferred option (job_id + candidate_id)",
      "get-export-formats then export-design format=png (download immediately — signed URLs expire)",
      "Save under output/images/<jobId>/ — or: npx tsx scripts/run-canva-mcp-job.mts <jobId>",
    ],
    cursorPrompt,
    canvaPrompt: primaryQuery,
    rest: opts.rest,
  };
}

export function toCanvaDesignMeta(opts: {
  brief: CanvaDesignBrief;
  briefPath: string;
  jobId: string;
}): CanvaDesignMeta {
  const rel = opts.briefPath.includes("output/images/")
    ? opts.briefPath.slice(opts.briefPath.indexOf("output/images/"))
    : `output/images/${opts.jobId}/canva-design-brief.json`;
  const briefUrl = `/${rel.replace(/\\/g, "/")}`;
  return {
    provider: "canva_mcp",
    briefPath: opts.briefPath,
    briefUrl,
    jobId: opts.jobId,
    cursorPrompt: opts.brief.cursorPrompt,
    canvaPrompt: opts.brief.canvaPrompt,
    mcpToolArgs: opts.brief.mcpToolArgs,
    mcpChecklist: opts.brief.mcpChecklist,
    designType: opts.brief.mcpToolArgs["generate-design"].design_type,
    placeholderImages: false,
    restAttempted: Boolean(opts.brief.rest?.attempted),
  };
}

/**
 * Write canva-design-brief.json into the image job output directory.
 */
export async function writeCanvaDesignBrief(opts: {
  outputDir: string;
  jobId?: string;
  pkg: LinkedInStaticPostPackage;
  brief: BrandBrief;
  jobs: ImagePromptJob[];
  aspectMode: AspectMode;
  dimensions: ImageDimensions;
}): Promise<{
  briefPath: string;
  brief: CanvaDesignBrief;
  canvaDesign: CanvaDesignMeta;
}> {
  await mkdir(opts.outputDir, { recursive: true });

  const fallbackJob: ImagePromptJob = {
    index: 0,
    role: "primary",
    headlineHint: opts.pkg.hook,
  };
  const primaryQuery = buildCanvaPrompt({
    pkg: opts.pkg,
    brief: opts.brief,
    job: opts.jobs[0] ?? fallbackJob,
    dimensions: opts.dimensions,
  });
  const rest = await tryCanvaRestDesign({
    query: primaryQuery,
    dimensions: opts.dimensions,
  });

  const brief = buildCanvaDesignBrief({ ...opts, rest });
  const briefPath = path.join(opts.outputDir, "canva-design-brief.json");
  await writeFile(briefPath, JSON.stringify(brief, null, 2), "utf8");

  const jobId =
    opts.jobId ||
    path.basename(opts.outputDir.replace(/[/\\]+$/, "")) ||
    "unknown";

  const canvaDesign = toCanvaDesignMeta({ brief, briefPath, jobId });
  await writeFile(
    path.join(opts.outputDir, "canva-mcp-prompt.txt"),
    brief.cursorPrompt,
    "utf8",
  );

  return { briefPath, brief, canvaDesign };
}
