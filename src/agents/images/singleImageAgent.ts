import type {
  BrandBrief,
  GeneratedImage,
  LinkedInStaticPostPackage,
} from "../../types.js";
import type { AspectMode } from "./dimensions.js";
import { generateOneImage } from "./generateOne.js";
import type { ImagePromptJob } from "./promptBuilder.js";

/**
 * Generate a single LinkedIn static image from the visual brief.
 */
export async function runSingleImageAgent(opts: {
  pkg: LinkedInStaticPostPackage;
  brief: BrandBrief;
  job: ImagePromptJob;
  jobId: string;
  aspectMode: AspectMode;
  dryRun: boolean;
  critiquePrompts?: boolean;
}): Promise<GeneratedImage> {
  const result = await generateOneImage(opts);
  return {
    path: result.path,
    url: result.url,
    width: result.width,
    height: result.height,
    role: result.role,
    slide_index: result.slide_index,
    prompt: result.prompt,
  };
}
