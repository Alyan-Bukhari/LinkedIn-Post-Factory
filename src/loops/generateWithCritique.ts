import { critiquePackage } from "../agents/critic.js";
import { runImageOrchestrator } from "../agents/images/imageOrchestrator.js";
import { hydrateLinkedInPackage } from "../lib/hydrateLinkedInPackage.js";
import type { SpecialistAgent } from "../types.js";
import type {
  BrandBrief,
  CriticReport,
  GenerateResult,
  GeneratedFields,
  LinkedInStaticPostPackage,
  LoopRecord,
  PatternEntry,
  GenerateInputs,
  PostType,
  SpecialistContext,
} from "../types.js";
import { selectPatternsByIds } from "../loaders/dataLoader.js";

export interface CritiqueLoopOptions {
  postType: PostType;
  topic: string;
  inputs: GenerateInputs;
  /** Canonical fields — required for every copy run. */
  generatedFields: GeneratedFields;
  specialist: SpecialistAgent;
  brief: BrandBrief;
  allPatterns: PatternEntry[];
  fewShots?: SpecialistContext["fewShots"];
  outputFocus?: string;
  dryRun: boolean;
  minLoops: number;
  maxLoops: number;
  passScore: number;
  providerLabel: string;
  modelLabel?: string;
  briefLoaded: boolean;
  patternsLoaded: boolean;
  postTypesLoaded?: boolean;
  examplesLoaded?: boolean;
  /** When true, generate PNG assets after the text critique loop. Default false. */
  generateImages?: boolean;
}

/**
 * Multi-loop generation: draft → critic QA → revise.
 * Runs at least `minLoops` (default 2) and at most `maxLoops` (default 3).
 * Stops early after minLoops only when critic passes.
 */
export async function generateWithCritique(
  opts: CritiqueLoopOptions,
): Promise<GenerateResult> {
  const mappedPatterns = selectPatternsByIds(
    opts.allPatterns,
    opts.specialist.patternIds,
  );

  const history: LoopRecord[] = [];
  let current: LinkedInStaticPostPackage | undefined;
  let lastCritic: CriticReport | undefined;
  let loopsRun = 0;

  for (let loop = 1; loop <= opts.maxLoops; loop++) {
    loopsRun = loop;
    const isRevision = Boolean(current && lastCritic);

    const rawPkg = await opts.specialist.generate({
      postType: opts.postType,
      topic: opts.topic,
      inputs: opts.inputs,
      generatedFields: opts.generatedFields,
      brief: opts.brief,
      patterns: mappedPatterns,
      fewShots: opts.fewShots,
      outputFocus: opts.outputFocus,
      priorPackage: isRevision ? current : undefined,
      criticNotes: isRevision ? lastCritic?.revisionRequests : undefined,
      loop,
      dryRun: opts.dryRun,
    });

    // Hydrate after every draft/revision so Zod-required minute fields never stay undefined.
    const pkg = hydrateLinkedInPackage(rawPkg, {
      postType: opts.postType,
      topic: opts.topic,
      generatedFields: opts.generatedFields,
      brief: opts.brief,
      patternIds: opts.specialist.patternIds,
      inputs: opts.inputs,
    });

    current = {
      ...pkg,
      generated_fields: opts.generatedFields,
      topic: opts.topic,
    };
    history.push({
      loop,
      phase: isRevision ? "revise" : "draft",
      package: pkg,
    });

    const critic = await critiquePackage({
      pkg,
      brief: opts.brief,
      patterns: mappedPatterns,
      dryRun: opts.dryRun,
      passScore: opts.passScore,
      loop,
    });

    lastCritic = critic;
    history.push({
      loop,
      phase: "critique",
      critic,
    });

    const metMinimum = loop >= opts.minLoops;
    if (critic.passed && metMinimum) {
      break;
    }
    // If passed early but minLoops not met, continue with a polish revise
    if (critic.passed && !metMinimum) {
      lastCritic = {
        ...critic,
        passed: false,
        revisionRequests: [
          ...(critic.revisionRequests.length
            ? critic.revisionRequests
            : [
                "Minimum loop polish: sharpen hook specificity and verify minute publish details.",
              ]),
        ],
        summary: `${critic.summary} Continuing to satisfy minLoops=${opts.minLoops}.`,
      };
    }
  }

  if (!current || !lastCritic) {
    throw new Error("generateWithCritique produced no package");
  }

  // Package delivery succeeded. Critic miss is a warning, not a hard API/UI fail.
  // Soft-pass when avg ≥ 7; after max loops always deliver with ok:true + warnings.
  const scoreFloor = 7;
  const warnings: string[] = [];
  let criticFinal = lastCritic;

  if (!lastCritic.passed && lastCritic.averageScore >= scoreFloor) {
    criticFinal = {
      ...lastCritic,
      passed: true,
      summary: `${lastCritic.summary} Soft-passed: averageScore ${lastCritic.averageScore}/10 ≥ ${scoreFloor}.`,
    };
    if (lastCritic.revisionRequests.length) {
      warnings.push(
        ...lastCritic.revisionRequests.map((r) => `Critic polish: ${r}`),
      );
    }
  } else if (!lastCritic.passed) {
    warnings.push(
      `Critic did not pass after ${loopsRun} loops (avg ${lastCritic.averageScore}/10, need ≥${opts.passScore}). Package delivered for review.`,
      ...lastCritic.revisionRequests.map((r) => `Critic: ${r}`),
    );
  }

  const ok = true;

  let finalPackage = current;
  let canvaDesign: GenerateResult["canvaDesign"];
  let imageJobId: string | undefined;
  if (opts.generateImages) {
    const imageResult = await runImageOrchestrator({
      pkg: current,
      brief: opts.brief,
      dryRun: opts.dryRun,
      critiquePrompts: true,
    });
    finalPackage = {
      ...current,
      generated_images: imageResult.generated_images,
    };
    canvaDesign = imageResult.canvaDesign as GenerateResult["canvaDesign"];
    imageJobId = imageResult.jobId;
  }

  const packageWithFields: LinkedInStaticPostPackage = {
    ...finalPackage,
    generated_fields: opts.generatedFields,
    topic: opts.topic,
  };

  return {
    ok,
    dryRun: opts.dryRun,
    postType: opts.postType,
    topic: opts.topic,
    generated_fields: opts.generatedFields,
    package: packageWithFields,
    ...(opts.generateImages && packageWithFields.generated_images
      ? {
          generatedImages: packageWithFields.generated_images,
          generated_images: packageWithFields.generated_images,
        }
      : {}),
    ...(canvaDesign ? { canvaDesign } : {}),
    criticFinal,
    loopsRun,
    history,
    ...(warnings.length ? { warnings } : {}),
    meta: {
      provider: opts.providerLabel,
      model: opts.modelLabel,
      briefLoaded: opts.briefLoaded,
      patternsLoaded: opts.patternsLoaded,
      postTypesLoaded: opts.postTypesLoaded,
      examplesLoaded: opts.examplesLoaded,
      patternIdsMapped: opts.specialist.patternIds,
      generatedAt: new Date().toISOString(),
      fieldsSource: opts.generatedFields.source,
      ...(imageJobId ? { imageJobId } : {}),
      ...(canvaDesign ? { canvaDesign } : {}),
    },
  };
}
