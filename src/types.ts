import { z } from "zod";
import {
  optionalStringField,
  stringField,
  toStringField,
} from "./lib/coerceStringField.js";

/** Canonical post types the engine supports. */
export const POST_TYPES = [
  "myth_bust_static",
  "metric_case_static",
  "process_ladder_static",
  "opinion_hot_take_static",
  "before_after_static",
  "field_guide_static",
  "carousel_static",
  "soft_cta_authority_static",
] as const;

export type PostType = (typeof POST_TYPES)[number];

export const PostTypeSchema = z.enum(POST_TYPES);

/** Optional free-form inputs from UI / CLI. */
export const GenerateInputsSchema = z
  .object({
    audience: optionalStringField(),
    offer: optionalStringField(),
    proofMetric: optionalStringField(),
    proof_metric: optionalStringField(),
    lane: optionalStringField(),
    proofPoints: z.array(z.string()).optional(),
    constraints: z.array(z.string()).optional(),
    ctaPreference: optionalStringField(),
    cta_preference: optionalStringField(),
    linkUrl: z.string().url().optional(),
    clientOrProject: optionalStringField(),
    metrics: z.array(z.string()).optional(),
    myths: z.array(z.string()).optional(),
    steps: z.array(z.string()).optional(),
    beforeState: optionalStringField(),
    afterState: optionalStringField(),
    slideCount: z.number().int().min(3).max(12).optional(),
    extraContext: optionalStringField(),
  })
  .passthrough();

export type GenerateInputs = z.infer<typeof GenerateInputsSchema>;

/** Canonical AI/user field set used across copy, images, and publish. */
export const FieldSourceSchema = z.enum(["ai", "user", "mixed"]);
export type FieldSource = z.infer<typeof FieldSourceSchema>;

export const GeneratedFieldsSchema = z.object({
  topic: stringField(3),
  offer: stringField(1),
  audience: stringField(1),
  proof_metric: stringField(1),
  cta_preference: stringField(1),
  source: FieldSourceSchema,
  rationale: optionalStringField(),
});

export type GeneratedFields = z.infer<typeof GeneratedFieldsSchema>;

export const GeneratorEngineSchema = z.enum([
  "local",
  "third_party",
  "hybrid",
]);
export type GeneratorEngine = z.infer<typeof GeneratorEngineSchema>;

export const PublishViaSchema = z.enum([
  "taplio",
  "linkedin_local",
  "none",
  "auto",
  "local", // legacy alias → linkedin_local
  "ayrshare", // legacy only — never default
]);
export type PublishVia = z.infer<typeof PublishViaSchema>;

export const GenerateRequestSchema = z.object({
  postType: PostTypeSchema,
  /** Optional — Field Generator fills when omitted or empty. */
  topic: z.preprocess((val) => {
    if (val === undefined || val === null) return "";
    return toStringField(val);
  }, z.string().default("")),
  inputs: GenerateInputsSchema.optional().default({}),
  dryRun: z.boolean().optional(),
  /** When true, run image agents and attach `package.generated_images`. Default false. */
  generateImages: z.boolean().optional().default(false),
  /** When true, publish to LinkedIn after copy (+ images when requested). */
  publish: z.boolean().optional().default(false),
  /**
   * Pipeline mode:
   * - local (default): Cursor/local craft + Canva images
   * - hybrid: same craft path; publish via Taplio/local/download (not Ayrshare)
   * - third_party: legacy label — craft still Cursor/local; Ayrshare only if publishVia=ayrshare
   */
  generatorEngine: GeneratorEngineSchema.optional().default("local"),
  /**
   * LinkedIn publish path:
   * - taplio | linkedin_local | none (download package)
   * - auto: Taplio → LinkedIn local → download (never Ayrshare)
   * - ayrshare: legacy only when explicitly set
   * - local: legacy alias for linkedin_local
   */
  publishVia: PublishViaSchema.optional().default("auto"),
  /**
   * When true AND all five fields are provided non-empty, skip AI field generation.
   * Otherwise fields are always AI-generated (with user overrides winning).
   */
  fieldsLocked: z.boolean().optional().default(false),
  /** When locking, preserve AI/mixed provenance from the UI field step. */
  lockedSource: FieldSourceSchema.optional(),
});

export type GenerateRequest = z.infer<typeof GenerateRequestSchema>;

/** Publish step result (live or dry-run mock). */
export const PublishResultSchema = z
  .object({
    ok: z.boolean(),
    dryRun: z.boolean().optional(),
    url: z.string().nullable().optional(),
    postUrl: z.string().nullable().optional(),
    linkedin_post_url: z.string().nullable().optional(),
    linkedin_post_id: z.string().nullable().optional(),
    id: z.string().nullable().optional(),
    upload_results: z
      .array(
        z.object({
          localPath: z.string(),
          imageUrn: z.string().optional(),
          ok: z.boolean(),
          dryRun: z.boolean().optional(),
          error: z.string().optional(),
          skipped: z.boolean().optional(),
          skipReason: z.string().optional(),
        }),
      )
      .optional(),
    manifest: z.record(z.unknown()).optional(),
    requestPayload: z.record(z.unknown()).optional(),
    message: z.string().optional(),
    error: z.string().optional(),
    agentRan: z.string().optional(),
  })
  .passthrough();

export type PublishResult = z.infer<typeof PublishResultSchema>;

export const CarouselSlideSchema = z.object({
  slideNumber: z.number().int().positive(),
  headline: z.string(),
  body: z.string(),
  visualNote: z.string(),
  wordBudget: z.string().optional(),
});

export type CarouselSlide = z.infer<typeof CarouselSlideSchema>;

export const MediaSpecSchema = z.object({
  format: z
    .enum([
      "single_image",
      "multi_image",
      "carousel_pdf",
      "document",
      "text_only",
    ])
    .default("single_image"),
  aspectRatio: z.string().default("1:1"),
  recommendedSizePx: z.string().default("1080x1080"),
  fileType: z.string().default("PNG/JPG"),
  safeMarginNotes: z.string().optional(),
});

export const VisualBriefSchema = z.object({
  concept: z.string(),
  composition: z.string().default(
    "Square 1:1 premium thought-leadership: dark moody navy/black atmospheric field; bold white ALL-CAPS headline top-left; cool-blue support bottom-left; cyan tangled lines converging into one clean beam; optional architectural corridor; quiet logo space",
  ),
  typography: z.string().default(
    "Bold white ALL-CAPS neo-grotesk headline top-left; smaller cool-blue support bottom-left; high contrast; generous negative space",
  ),
  colorDirection: z.string().default(
    "Deep navy/black #050A14–#0A0E1A; electric cyan beam #00D4FF / #5B8CFF; white #FFFFFF headline; cool-blue support; lime #E8FF47 UI-secondary only",
  ),
  mustInclude: z.array(z.string()).default([]),
  mustAvoid: z.array(z.string()).default([]),
  altText: z.string().default(""),
});

/** Role of a generated LinkedIn static image asset. */
export const GeneratedImageRoleSchema = z.enum([
  "primary",
  "carousel_slide",
  "before",
  "after",
  "supporting",
]);

export type GeneratedImageRole = z.infer<typeof GeneratedImageRoleSchema>;

/**
 * File produced by the image agent layer.
 * Paths are relative to project root (e.g. `output/images/<jobId>/01.png`).
 */
export const GeneratedImageSchema = z.object({
  path: z.string(),
  url: z.string().optional(),
  /**
   * Fresh Canva `export-design` HTTPS URL (when IMAGE_PROVIDER=canva MCP live).
   * Preferred for Ayrshare `mediaUrls` on Free/Basic plans that block `/api/media/upload`.
   */
  canvaExportUrl: z.string().url().optional(),
  /**
   * True when `brand/logo-beta-works.png` was sharp-composited onto this PNG.
   * When set, Ayrshare should prefer uploading the local file (logo on creative)
   * over a raw Canva export URL that lacks the burn-in.
   */
  logoOverlayApplied: z.boolean().optional(),
  /**
   * Public HTTPS URL of the logo-composited PNG (Ayrshare media upload or
   * temporary host). Preferred over canvaExportUrl when present.
   */
  logoCompositedHttpsUrl: z.string().url().optional(),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  role: GeneratedImageRoleSchema,
  slide_index: z.number().int().positive().optional(),
  prompt: z.string(),
});

export type GeneratedImage = z.infer<typeof GeneratedImageSchema>;

/** Pipeline/UI asset — more permissive than the image-agent schema. */
export const GeneratedImageAssetSchema = GeneratedImageSchema.extend({
  width: z.number().int().positive().optional(),
  height: z.number().int().positive().optional(),
  role: z.string().optional(),
  prompt: z.string().optional(),
  slideIndex: z.number().int().positive().optional(),
  altText: z.string().optional(),
  mimeType: z.string().optional(),
}).passthrough();

export type GeneratedImageAsset = z.infer<typeof GeneratedImageAssetSchema>;

const CtaSchema = z.preprocess((val) => {
  if (typeof val === "string") {
    return { inPost: val, softVsHard: "soft" as const };
  }
  if (val && typeof val === "object" && !Array.isArray(val)) {
    const o = val as Record<string, unknown>;
    const inPost =
      typeof o.inPost === "string"
        ? o.inPost
        : typeof o.text === "string"
          ? o.text
          : typeof o.label === "string"
            ? o.label
            : typeof o.cta === "string"
              ? o.cta
              : undefined;
    const softRaw = String(o.softVsHard ?? o.type ?? "soft").toLowerCase();
    const softVsHard =
      softRaw === "hard" || softRaw === "none" || softRaw === "soft"
        ? softRaw
        : "soft";
    return {
      ...o,
      inPost: inPost ?? "Reply with where you're stuck — we'll send a 24h plan.",
      softVsHard,
    };
  }
  return val;
}, z.object({
  inPost: z.string(),
  firstComment: z.string().optional(),
  softVsHard: z.enum(["soft", "hard", "none"]).default("soft"),
}));

const QualityChecklistSchema = z.preprocess((val) => {
  if (val == null) return undefined;
  if (Array.isArray(val)) return val;
  if (typeof val === "object") {
    const o = val as Record<string, unknown>;
    if (Array.isArray(o.items)) return o.items;
    if (Array.isArray(o.checklist)) return o.checklist;
    if (Array.isArray(o.checks)) return o.checks;
  }
  return val;
}, z
  .array(
    z.object({
      item: z.string(),
      passed: z.boolean(),
      note: z.string().optional(),
    }),
  )
  .optional());

/** Full publish-ready LinkedIn static post package. */
export const LinkedInStaticPostPackageSchema = z.object({
  postType: PostTypeSchema,
  topic: z.string().default(""),
  patternIdsUsed: z.array(z.string()).default([]),
  hook: z.string(),
  caption: z.string(),
  firstComment: z.string().default(""),
  hashtags: z.array(z.string()).max(6).default([]),
  cta: CtaSchema,
  media: MediaSpecSchema.default({
    format: "single_image",
    aspectRatio: "1:1",
    recommendedSizePx: "1080x1080",
    fileType: "PNG/JPG",
    safeMarginNotes: "Keep key text inside 80px safe margins",
  }),
  visualBrief: VisualBriefSchema,
  carouselSlides: z.array(CarouselSlideSchema).optional(),
  /** Populated when `generateImages: true` — actual PNG files on disk. */
  generated_images: z.array(GeneratedImageSchema).optional(),
  /** Fields that drove copy + image prompts for this package. */
  generated_fields: GeneratedFieldsSchema.optional(),
  publishDetails: z
    .object({
      suggestedDayparts: z.array(z.string()).default([]),
      timezoneHint: z.string().default("Audience-local"),
      employeeAmplificationNote: z.string().default(""),
      linkPlacement: z
        .enum(["in_post", "first_comment", "none"])
        .default("none"),
      linkUrl: z.string().optional(),
      mentionSuggestions: z.array(z.string()).default([]),
      accessibilityChecklist: z.array(z.string()).default([]),
      characterCount: z.number().int().nonnegative().default(0),
      estimatedReadSeconds: z.number().int().positive().default(30),
    })
    .default({
      suggestedDayparts: ["Tue 09:00–11:00", "Thu 08:30–10:30"],
      timezoneHint: "Audience-local",
      employeeAmplificationNote: "",
      linkPlacement: "none",
      mentionSuggestions: [],
      accessibilityChecklist: [],
      characterCount: 0,
      estimatedReadSeconds: 30,
    }),
  brandVoiceNotes: z.array(z.string()).default([]),
  originalityNotes: z.array(z.string()).default([]),
  minuteDetails: z
    .object({
      lineBreaksStrategy: z
        .string()
        .default(
          "Short paragraphs; blank line between beats; hook alone on line 1",
        ),
      emojiPolicy: z.string().default("0–1 max; prefer none"),
      punctuationStyle: z
        .string()
        .default("Em dashes sparingly; periods over exclamation marks"),
      spellingLocale: z.string().default("en-GB"),
      followUpCommentIdeas: z.array(z.string()).default([]),
    })
    .default({
      lineBreaksStrategy:
        "Short paragraphs; blank line between beats; hook alone on line 1",
      emojiPolicy: "0–1 max; prefer none",
      punctuationStyle: "Em dashes sparingly; periods over exclamation marks",
      spellingLocale: "en-GB",
      followUpCommentIdeas: [],
    }),
  qualityChecklist: QualityChecklistSchema,
  complianceNotes: z.string().optional(),
  audienceSegment: z.string().optional(),
  suggestedPostingWindow: z.string().optional(),
});

export type LinkedInStaticPostPackage = z.infer<
  typeof LinkedInStaticPostPackageSchema
>;

export const CriticDimensionSchema = z.object({
  score: z.number().min(0).max(10),
  notes: z.string(),
});

export const CriticReportSchema = z.object({
  passed: z.boolean().default(false),
  averageScore: z.number().min(0).max(10).default(0),
  dimensions: z.object({
    hookStrength: CriticDimensionSchema,
    betaWorksVoiceFit: CriticDimensionSchema,
    linkedInStaticSuitability: CriticDimensionSchema,
    originalityVsScouted: CriticDimensionSchema,
    completenessOfMinuteDetails: CriticDimensionSchema,
  }),
  revisionRequests: z.array(z.string()).default([]),
  summary: z.string(),
});

export type CriticReport = z.infer<typeof CriticReportSchema>;

export const LoopRecordSchema = z.object({
  loop: z.number().int().positive(),
  phase: z.enum(["draft", "critique", "revise"]),
  package: LinkedInStaticPostPackageSchema.optional(),
  critic: CriticReportSchema.optional(),
});

export type LoopRecord = z.infer<typeof LoopRecordSchema>;

export const GenerateResultSchema = z.object({
  ok: z.boolean(),
  dryRun: z.boolean(),
  postType: PostTypeSchema,
  topic: z.string(),
  /** Always present — AI / user / mixed fields used for this run. */
  generated_fields: GeneratedFieldsSchema,
  package: LinkedInStaticPostPackageSchema,
  criticFinal: CriticReportSchema,
  /** Copy/critic loop count (backward compatible). */
  loopsRun: z.number().int().positive(),
  agentRan: z.string().optional(),
  history: z.array(LoopRecordSchema),
  /** Non-fatal issues (e.g. critic polish after max loops). Present when ok stays true. */
  warnings: z.array(z.string()).optional(),
  generatedImages: z.array(GeneratedImageAssetSchema).optional(),
  /** Snake_case alias — also mirrored onto `package.generated_images`. */
  generated_images: z.array(GeneratedImageAssetSchema).optional(),
  publishResult: PublishResultSchema.optional(),
  linkedin_post_url: z.string().nullable().optional(),
  linkedin_post_id: z.string().nullable().optional(),
  upload_results: PublishResultSchema.shape.upload_results,
  agentsInvolved: z
    .object({
      fields: z.string().optional(),
      copy: z.string(),
      image: z.string().optional(),
      publish: z.string().optional(),
    })
    .optional(),
  imageLoopsRun: z.number().int().nonnegative().optional(),
  loops: z
    .object({
      fields: z.number().int().nonnegative().optional(),
      copy: z.number().int().nonnegative(),
      image: z.number().int().nonnegative().optional(),
      publish: z.number().int().nonnegative().optional(),
    })
    .optional(),
  expectedImageCount: z.number().int().nonnegative().optional(),
  meta: z.object({
    provider: z.string(),
    model: z.string().optional(),
    briefLoaded: z.boolean(),
    patternsLoaded: z.boolean(),
    postTypesLoaded: z.boolean().optional(),
    examplesLoaded: z.boolean().optional(),
    patternIdsMapped: z.array(z.string()),
    generatedAt: z.string(),
    mock: z.boolean().optional(),
    /** local_template when Max Pack/local ran without LLM keys */
    copyMode: z.string().optional(),
    generateImages: z.boolean().optional(),
    publish: z.boolean().optional(),
    fieldsSource: FieldSourceSchema.optional(),
    generatorEngine: GeneratorEngineSchema.optional(),
    /** Copy engine actually used after Max Pack / third-party fallback. */
    effectiveCopyEngine: GeneratorEngineSchema.optional(),
    publishVia: z
      .enum(["taplio", "linkedin_local", "none", "ayrshare", "local"])
      .optional(),
    thirdPartyProvider: z.string().optional(),
    /** Present when Ayrshare AI generate failed (e.g. Max Pack) and local specialists ran instead. */
    copyFallbackFrom: z.string().optional(),
    copyFallbackReason: z.string().optional(),
    /** Image provider used for this run (openai | mock | canva). */
    imageProvider: z.string().optional(),
    imageJobId: z.string().optional(),
    /** Canva MCP brief + ready tool args when images were generated. */
    canvaDesign: z
      .object({
        provider: z.literal("canva_mcp"),
        briefPath: z.string(),
        briefUrl: z.string(),
        jobId: z.string(),
        cursorPrompt: z.string(),
        canvaPrompt: z.string().optional(),
        designType: z.string().optional(),
        placeholderImages: z.boolean().optional(),
        restAttempted: z.boolean().optional(),
        mcpLive: z.boolean().optional(),
        designId: z.string().optional(),
        designUrl: z.string().optional(),
        /** Canva export-design HTTPS URLs (Ayrshare mediaUrls fallback / prefer). */
        exportUrls: z.array(z.string()).optional(),
        export_urls: z.array(z.string()).optional(),
        mcpChecklist: z.array(z.string()).optional(),
        mcpToolArgs: z.record(z.unknown()).optional(),
      })
      .passthrough()
      .optional(),
  }),
  /** Convenience mirror of meta.canvaDesign for UI. */
  canvaDesign: z
    .object({
      provider: z.literal("canva_mcp"),
      briefPath: z.string(),
      briefUrl: z.string(),
      jobId: z.string(),
      cursorPrompt: z.string(),
      designType: z.string().optional(),
      placeholderImages: z.boolean().optional(),
      restAttempted: z.boolean().optional(),
      exportUrls: z.array(z.string()).optional(),
      export_urls: z.array(z.string()).optional(),
      mcpChecklist: z.array(z.string()).optional(),
      mcpToolArgs: z.record(z.unknown()).optional(),
    })
    .passthrough()
    .optional(),
});

export type GenerateResult = z.infer<typeof GenerateResultSchema>;

export interface BrandBrief {
  version?: number;
  source?: string;
  brand: {
    name: string;
    tagline: string;
    site: string;
    linkedin: string;
    email?: string;
    positioning: string;
  };
  voice: {
    tone: string[];
    do: string[];
    dont: string[];
    phrases: string[];
  };
  lanes: string[];
  icp: string;
  ctaDefaults: string[];
  linkedinDefaults: {
    primaryChannel: string;
    preferredFormat: string;
    hashtagStyle: string;
    firstCommentStrategy: string;
    employeeAmplification: string;
  };
  visualCues?: {
    primaryBg?: string;
    accent?: string;
    text?: string;
    aesthetic?: string;
  };
  /** Original sibling brief payload when loaded from scouting-shaped JSON. */
  raw?: Record<string, unknown>;
}

export interface PatternEntry {
  id: string;
  name: string;
  contentType?: string;
  structure: string;
  captionFormula?: string;
  visualRecipe?: string;
  bestFor?: string;
  recreateTips?: string;
  recreateChecklist?: string;
  bestForLanes?: string;
  betaWorksAngle?: string;
  exampleCompanies?: string;
  staticLinkedInSuitable?: boolean;
}

export interface PatternsFile {
  version?: number;
  source?: string;
  patterns: PatternEntry[];
}

export interface SpecialistContext {
  postType: PostType;
  topic: string;
  inputs: GenerateInputs;
  /** Canonical five fields — must be used in copy (and mirrored into package). */
  generatedFields?: GeneratedFields;
  brief: BrandBrief;
  patterns: PatternEntry[];
  fewShots?: Array<{
    postId: string;
    companyName?: string;
    suggestedPatternId?: string;
    headlineHook?: string;
    structureFields?: Record<string, unknown>;
    whyItWorks?: string;
    usage?: string;
  }>;
  outputFocus?: string;
  priorPackage?: LinkedInStaticPostPackage;
  criticNotes?: string[];
  loop: number;
  dryRun: boolean;
}

export interface SpecialistAgent {
  postType: PostType;
  patternIds: string[];
  description: string;
  generate(ctx: SpecialistContext): Promise<LinkedInStaticPostPackage>;
}
