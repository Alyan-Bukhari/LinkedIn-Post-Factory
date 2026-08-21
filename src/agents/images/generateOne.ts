import path from "node:path";
import { PROJECT_ROOT } from "../../config.js";
import type {
  BrandBrief,
  GeneratedImage,
  LinkedInStaticPostPackage,
} from "../../types.js";
import {
  dimensionsForMode,
  type AspectMode,
} from "./dimensions.js";
import {
  critiqueImagePrompt,
  IMAGE_PROMPT_MAX_LOOPS,
} from "./imageCritic.js";
import {
  buildImagePrompt,
  type ImagePromptJob,
} from "./promptBuilder.js";
import { renderImage, writeImageFile } from "./provider.js";

export async function generateOneImage(opts: {
  pkg: LinkedInStaticPostPackage;
  brief: BrandBrief;
  job: ImagePromptJob;
  jobId: string;
  aspectMode: AspectMode;
  dryRun: boolean;
  /** Optional QA loop on prompts before generate. Default true. */
  critiquePrompts?: boolean;
}): Promise<GeneratedImage & { provider: string; model?: string }> {
  const dims = dimensionsForMode(opts.aspectMode);
  let refinementNotes: string[] | undefined;
  let prompt = buildImagePrompt({
    pkg: opts.pkg,
    brief: opts.brief,
    job: opts.job,
  });

  const runCritic = opts.critiquePrompts !== false;
  if (runCritic) {
    for (let loop = 1; loop <= IMAGE_PROMPT_MAX_LOOPS; loop++) {
      const critique = await critiqueImagePrompt({
        prompt,
        pkg: opts.pkg,
        brief: opts.brief,
        dryRun: opts.dryRun,
        role: opts.job.role,
      });
      if (critique.passed || !critique.refinementRequests.length) break;
      if (loop >= IMAGE_PROMPT_MAX_LOOPS) break;
      refinementNotes = critique.refinementRequests;
      prompt = buildImagePrompt({
        pkg: opts.pkg,
        brief: opts.brief,
        job: opts.job,
        refinementNotes,
      });
    }
  }

  const fileName = `${String(opts.job.index).padStart(2, "0")}.png`;
  const relPath = path.join("output", "images", opts.jobId, fileName);
  const absPath = path.join(PROJECT_ROOT, relPath);

  const rendered = await renderImage({
    prompt,
    dimensions: dims,
    aspectMode: opts.aspectMode,
    label: opts.job.headlineHint,
    supportLine: opts.job.bodyHint,
    brief: opts.brief,
    dryRun: opts.dryRun,
  });

  await writeImageFile(absPath, rendered.buffer);

  // HTTP-servable path (server.ts + Vite proxy: /output → output/)
  const rel = relPath.replace(/\\/g, "/");
  return {
    path: rel,
    url: `/${rel}`,
    width: dims.width,
    height: dims.height,
    role: opts.job.role,
    slide_index: opts.job.slide_index,
    prompt,
    provider: rendered.provider,
    model: rendered.model,
  };
}
