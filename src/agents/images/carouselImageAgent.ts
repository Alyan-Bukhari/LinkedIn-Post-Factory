import type {
  BrandBrief,
  GeneratedImage,
  LinkedInStaticPostPackage,
} from "../../types.js";
import type { AspectMode } from "./dimensions.js";
import { generateOneImage } from "./generateOne.js";
import type { ImagePromptJob } from "./promptBuilder.js";

/**
 * Generate one image per carousel / document slide.
 */
export async function runCarouselImageAgent(opts: {
  pkg: LinkedInStaticPostPackage;
  brief: BrandBrief;
  jobs: ImagePromptJob[];
  jobId: string;
  aspectMode: AspectMode;
  dryRun: boolean;
  critiquePrompts?: boolean;
}): Promise<GeneratedImage[]> {
  const images: GeneratedImage[] = [];
  for (const job of opts.jobs) {
    const result = await generateOneImage({
      pkg: opts.pkg,
      brief: opts.brief,
      job,
      jobId: opts.jobId,
      aspectMode: opts.aspectMode,
      dryRun: opts.dryRun,
      critiquePrompts: opts.critiquePrompts,
    });
    images.push({
      path: result.path,
      url: result.url,
      width: result.width,
      height: result.height,
      role: result.role,
      slide_index: result.slide_index,
      prompt: result.prompt,
    });
  }
  return images;
}
