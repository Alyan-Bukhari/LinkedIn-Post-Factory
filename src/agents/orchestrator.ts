import {
  getConfig,
  hasCraftLlmCredentials,
  isAyrshareAiGenerateEnabled,
  resolveLoopBounds,
} from "../config.js";
import {
  loadAllData,
  selectFewShots,
  type PostTypeConfig,
} from "../loaders/dataLoader.js";
import { getModel } from "../llm.js";
import {
  GenerateRequestSchema,
  type GenerateRequest,
  type GenerateResult,
  type GeneratorEngine,
  type PostType,
  type SpecialistAgent,
} from "../types.js";
import { AGENT_DISPLAY_NAMES, getSpecialist, normalizePostType } from "./registry.js";
import { generateWithCritique } from "../loops/generateWithCritique.js";
import {
  ensureGeneratedFields,
  fieldsToInputs,
} from "./fields/fieldGenerator.js";
import {
  createThirdPartySpecialist,
  THIRD_PARTY_AGENT,
} from "./thirdParty/thirdPartyPostGenerator.js";
import {
  isMaxPackRequiredError,
  MAX_PACK_FALLBACK_HINT,
} from "./thirdParty/ayrshareClient.js";

export class OrchestratorError extends Error {
  constructor(
    message: string,
    readonly code: "VALIDATION" | "REGISTRY" | "GENERATION" | "MAX_PACK_REQUIRED",
  ) {
    super(message);
    this.name = "OrchestratorError";
  }
}

function mergePatternIds(
  specialistIds: string[],
  config?: PostTypeConfig,
): string[] {
  if (!config?.mappedPatternIds?.length) return specialistIds;
  const set = new Set([...config.mappedPatternIds, ...specialistIds]);
  return [...set];
}

type CritiqueRunArgs = {
  engineType: PostType;
  topic: string;
  inputs: GenerateRequest["inputs"];
  generated_fields: GenerateResult["generated_fields"];
  specialistForRun: SpecialistAgent;
  data: Awaited<ReturnType<typeof loadAllData>>;
  typeConfig: PostTypeConfig | undefined;
  dryRun: boolean;
  minLoops: number;
  maxLoops: number;
  passScore: number;
  providerLabel: string;
  modelLabel?: string;
  generateImages: boolean;
};

async function runCopyCritique(args: CritiqueRunArgs): Promise<GenerateResult> {
  return generateWithCritique({
    postType: args.engineType,
    topic: args.topic,
    inputs: args.inputs ?? {},
    generatedFields: args.generated_fields,
    specialist: args.specialistForRun,
    brief: args.data.brief,
    allPatterns: args.data.patterns,
    fewShots: selectFewShots(
      args.data.examples,
      args.specialistForRun.patternIds,
      2,
    ),
    outputFocus: args.typeConfig?.outputFocus,
    dryRun: args.dryRun,
    minLoops: args.minLoops,
    maxLoops: args.maxLoops,
    passScore: args.passScore,
    providerLabel: args.providerLabel,
    modelLabel: args.modelLabel,
    briefLoaded: args.data.briefLoaded,
    patternsLoaded: args.data.patternsLoaded,
    postTypesLoaded: args.data.postTypesLoaded,
    examplesLoaded: args.data.examplesLoaded,
    generateImages: args.generateImages,
  });
}

/**
 * Orchestrator: fields → validate → pick specialist → critique loops → final package.
 * Third-party / hybrid: default Cursor/local craft for copy; Ayrshare for publish only.
 * Ayrshare AI generate (`/api/generate/post`) only when AYRSHARE_AI_GENERATE=1 (Max Pack).
 */
export async function orchestrate(
  request: GenerateRequest,
): Promise<GenerateResult> {
  let engineType: PostType;
  try {
    engineType = normalizePostType(String(request.postType));
  } catch (err) {
    throw new OrchestratorError((err as Error).message, "VALIDATION");
  }

  const parsed = GenerateRequestSchema.safeParse({
    ...request,
    postType: engineType,
  });
  if (!parsed.success) {
    throw new OrchestratorError(
      `Invalid generate request: ${parsed.error.message}`,
      "VALIDATION",
    );
  }

  const cfg = getConfig({
    dryRun: parsed.data.dryRun ?? getConfig().dryRun,
  });
  const { minLoops, maxLoops } = resolveLoopBounds(cfg);

  const generatorEngine: GeneratorEngine =
    parsed.data.generatorEngine ?? cfg.generatorEngine ?? "local";
  const useThirdPartyCopy =
    generatorEngine === "third_party" || generatorEngine === "hybrid";

  let specialist: SpecialistAgent;
  try {
    specialist = getSpecialist(engineType);
  } catch (err) {
    throw new OrchestratorError((err as Error).message, "REGISTRY");
  }

  const data = await loadAllData(cfg.dataDir);
  const typeConfig = data.postTypes.find((p) => p.engineId === engineType);
  const patternIds = mergePatternIds(specialist.patternIds, typeConfig);
  const modelInfo = cfg.dryRun ? null : getModel(cfg);

  const inputsIn = parsed.data.inputs ?? {};
  const seedTopic = (parsed.data.topic || "").trim() || undefined;

  const generated_fields = await ensureGeneratedFields({
    postType: engineType,
    brief: data.brief,
    patterns: data.patterns,
    seedTopic,
    overrides: {
      topic: seedTopic,
      offer: inputsIn.offer as string | undefined,
      audience: inputsIn.audience,
      proofMetric:
        (inputsIn.proofMetric as string | undefined) ||
        (inputsIn.proof_metric as string | undefined) ||
        inputsIn.metrics?.[0],
      ctaPreference:
        inputsIn.ctaPreference ||
        (inputsIn.cta_preference as string | undefined),
    },
    fieldsLocked: parsed.data.fieldsLocked === true,
    lockedSource: parsed.data.lockedSource,
    dryRun: cfg.dryRun,
  });

  const topic = generated_fields.topic;
  const inputs = fieldsToInputs(generated_fields, inputsIn) as typeof inputsIn;

  const localSpecialistForRun: SpecialistAgent = {
    ...specialist,
    patternIds,
  };
  const thirdPartySpecialistForRun: SpecialistAgent = {
    ...createThirdPartySpecialist(patternIds),
    postType: engineType,
    patternIds,
  };

  const localCopyLabel = AGENT_DISPLAY_NAMES[engineType];
  const baseCritique = {
    engineType,
    topic,
    inputs: inputs ?? {},
    generated_fields,
    data,
    typeConfig,
    dryRun: cfg.dryRun,
    minLoops,
    maxLoops,
    passScore: cfg.passScore,
    generateImages: parsed.data.generateImages === true,
  };

  let result: GenerateResult;
  const wantAyrshareAi =
    useThirdPartyCopy && isAyrshareAiGenerateEnabled();
  let copyAgentLabel = wantAyrshareAi ? THIRD_PARTY_AGENT : localCopyLabel;
  let effectiveCopyEngine: GeneratorEngine = wantAyrshareAi
    ? generatorEngine === "hybrid"
      ? "hybrid"
      : "third_party"
    : "local";
  let copyFallbackFrom: string | undefined;
  let copyFallbackReason: string | undefined;

  try {
    if (wantAyrshareAi) {
      try {
        result = await runCopyCritique({
          ...baseCritique,
          specialistForRun: thirdPartySpecialistForRun,
          providerLabel: cfg.dryRun ? "ayrshare-dry-run" : "ayrshare",
          modelLabel: "ayrshare-generate-post",
        });
      } catch (tpErr) {
        if (!isMaxPackRequiredError(tpErr)) {
          throw tpErr;
        }
        console.warn(
          "[orchestrator] AYRSHARE_AI_GENERATE=1 but Max Pack blocked AI generate — falling back to local specialist copy. Publish via Ayrshare still available when requested.",
        );
        // Local specialists need an LLM; without keys use the local template engine
        // (stronger than empty stubs) so preview still works. Live publish stays gated.
        const hasLlmKey = hasCraftLlmCredentials();
        const fallbackDryRun = cfg.dryRun || !hasLlmKey;
        const usedLocalTemplate = !hasLlmKey;
        if (usedLocalTemplate && !cfg.dryRun) {
          console.warn(
            "[orchestrator] No Cursor/OpenAI/Anthropic craft LLM — Max Pack local fallback using local template engine (live publish still requires craft copy).",
          );
        }
        try {
          result = await runCopyCritique({
            ...baseCritique,
            dryRun: fallbackDryRun,
            specialistForRun: localSpecialistForRun,
            providerLabel: usedLocalTemplate
              ? "local-template"
              : fallbackDryRun
                ? "dry-run"
                : modelInfo?.provider ?? cfg.provider,
            modelLabel:
              fallbackDryRun || usedLocalTemplate
                ? undefined
                : modelInfo?.label,
          });
        } catch (localErr) {
          throw new OrchestratorError(
            `Generation failed: Ayrshare Max Pack required and local fallback also failed: ${(localErr as Error).message}. ${MAX_PACK_FALLBACK_HINT}`,
            "MAX_PACK_REQUIRED",
          );
        }
        copyAgentLabel = localCopyLabel;
        effectiveCopyEngine = "local";
        copyFallbackFrom = "ayrshare_max_pack";
        copyFallbackReason = hasLlmKey
          ? MAX_PACK_FALLBACK_HINT
          : `${MAX_PACK_FALLBACK_HINT} (local template engine used — set LLM_PROVIDER=cursor + CURSOR_API_KEY, or OPENAI_API_KEY / ANTHROPIC_API_KEY, then restart npm run dev)`;
        if (usedLocalTemplate) {
          result = {
            ...result,
            meta: {
              ...result.meta,
              mock: true,
              copyMode: "local_template",
              provider: "local-template",
            },
          };
        }
      }
    } else {
      if (useThirdPartyCopy && !wantAyrshareAi) {
        console.info(
          "[orchestrator] Hybrid/Third-party: skipping Ayrshare AI generate (AYRSHARE_AI_GENERATE≠1). Using Cursor/local craft for copy; Ayrshare remains for publish.",
        );
      }
      const hasLlmKey = hasCraftLlmCredentials();
      const craftDryRun = cfg.dryRun || !hasLlmKey;
      const usedLocalTemplate = !hasLlmKey && !cfg.dryRun;
      if (usedLocalTemplate) {
        console.warn(
          "[orchestrator] No Cursor/OpenAI/Anthropic craft LLM — using local template engine (live publish still requires craft copy).",
        );
      }
      result = await runCopyCritique({
        ...baseCritique,
        dryRun: craftDryRun,
        specialistForRun: localSpecialistForRun,
        providerLabel: usedLocalTemplate
          ? "local-template"
          : craftDryRun
            ? "dry-run"
            : modelInfo?.provider ?? cfg.provider,
        modelLabel:
          craftDryRun || usedLocalTemplate ? undefined : modelInfo?.label,
      });
      if (usedLocalTemplate) {
        result = {
          ...result,
          meta: {
            ...result.meta,
            mock: true,
            copyMode: "local_template",
            provider: "local-template",
          },
        };
      }
      copyAgentLabel = localCopyLabel;
      // Third-party / hybrid with AYRSHARE_AI_GENERATE=0: craft is local/Cursor,
      // but the selected pipeline mode stays third_party|hybrid (Ayrshare publish).
      effectiveCopyEngine = "local";
    }

    return {
      ...result,
      generated_fields,
      agentRan: copyAgentLabel,
      agentsInvolved: {
        fields: "FieldGenerator",
        copy: copyAgentLabel,
        ...(result.agentsInvolved?.image
          ? { image: result.agentsInvolved.image }
          : {}),
        ...(result.agentsInvolved?.publish
          ? { publish: result.agentsInvolved.publish }
          : {}),
      },
      loops: {
        fields:
          parsed.data.fieldsLocked && generated_fields.source === "user" ? 0 : 1,
        copy: result.loopsRun,
        ...(result.loops?.image != null ? { image: result.loops.image } : {}),
        ...(result.loops?.publish != null
          ? { publish: result.loops.publish }
          : {}),
      },
      meta: {
        ...result.meta,
        generatorEngine,
        effectiveCopyEngine,
        // Publish connector stays Ayrshare for third_party/hybrid even when copy is local craft.
        thirdPartyProvider:
          useThirdPartyCopy || (wantAyrshareAi && !copyFallbackFrom)
            ? "ayrshare"
            : undefined,
        copyFallbackFrom,
        copyFallbackReason,
      },
    };
  } catch (err) {
    if (isMaxPackRequiredError(err)) {
      throw new OrchestratorError(
        `Generation failed: ${(err as Error).message}`,
        "MAX_PACK_REQUIRED",
      );
    }
    throw new OrchestratorError(
      `Generation failed: ${(err as Error).message}`,
      "GENERATION",
    );
  }
}
