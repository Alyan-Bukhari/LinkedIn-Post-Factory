import type { GenerateInputs, PostType } from "../types.js";

/** How many image files the image pipeline should create for a post type. */
export function expectedImageCount(
  postType: PostType,
  inputs?: GenerateInputs,
): number {
  if (postType === "carousel_static") {
    const n = inputs?.slideCount;
    if (typeof n === "number" && n >= 3 && n <= 12) return n;
    return 5;
  }
  if (postType === "before_after_static") return 2;
  return 1;
}

export function imageAgentNameFor(postType: PostType): string {
  if (postType === "carousel_static") return "CarouselImageAgent";
  if (postType === "before_after_static") return "BeforeAfterImageAgent";
  return "SingleImageAgent";
}

export const COPY_CRITIC_AGENT = "CriticQA";
export const IMAGE_ORCHESTRATOR_AGENT = "ImageOrchestrator";
export const PUBLISH_AGENT = "LinkedInPublisher";
