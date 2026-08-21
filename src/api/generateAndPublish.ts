import type { LinkedInPublishResult } from "../agents/publish/linkedinPublisher.js";
import type {
  GenerateInputs,
  GenerateResult,
  GeneratorEngine,
  PostType,
  PublishVia,
} from "../types.js";
import { generatePost, type GeneratePostArgs } from "./generate.js";

export interface GenerateAndPublishArgs {
  postType: PostType | string;
  /** Optional — Field Generator fills when omitted. */
  topic?: string;
  inputs?: GenerateInputs;
  /** LLM/mock dry-run for copy (+ image mock) generation. */
  dryRun?: boolean;
  /** Generate image files after the text package. */
  generateImages?: boolean;
  /**
   * Opt-in LinkedIn publish. Refused unless true AND
   * (LINKEDIN_DRY_RUN / linkedinDryRun OR token + author URN present).
   * Implies generateImages when images are missing.
   */
  publish?: boolean;
  /** Override LINKEDIN_DRY_RUN for the publish step only. */
  linkedinDryRun?: boolean;
  generatorEngine?: GeneratorEngine;
  publishVia?: PublishVia;
  /** Skip AI field generation when all five fields are provided. */
  fieldsLocked?: boolean;
}

export interface GenerateAndPublishResult extends GenerateResult {
  generateImages: boolean;
  published: boolean;
  upload_results?: LinkedInPublishResult["upload_results"];
}

/**
 * Pipeline entry: generate post package → optional images → optional LinkedIn publish.
 * Delegates to `generatePost` (which already implements the full flow).
 */
export async function generateAndPublish(
  args: GenerateAndPublishArgs,
): Promise<GenerateAndPublishResult> {
  const publish = Boolean(args.publish);
  const generateImages = Boolean(args.generateImages) || publish;

  const baseArgs: GeneratePostArgs = {
    postType: args.postType,
    topic: args.topic,
    inputs: args.inputs,
    dryRun: args.dryRun,
    generateImages,
    publish,
    linkedinDryRun: args.linkedinDryRun,
    generatorEngine: args.generatorEngine,
    publishVia: args.publishVia,
    fieldsLocked: args.fieldsLocked,
  };

  const result = await generatePost(baseArgs);

  return {
    ...result,
    generateImages: Boolean(
      result.generatedImages?.length || result.generated_images?.length,
    ),
    published: Boolean(result.publishResult?.ok),
    upload_results:
      result.upload_results ?? result.publishResult?.upload_results,
    linkedin_post_id:
      result.linkedin_post_id ?? result.publishResult?.linkedin_post_id ?? null,
    linkedin_post_url:
      result.linkedin_post_url ?? result.publishResult?.linkedin_post_url ?? null,
  };
}
