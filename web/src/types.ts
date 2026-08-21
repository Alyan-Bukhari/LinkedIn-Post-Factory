/** Client-facing types mirrored from engine `src/types.ts`. */

export type PostType =
  | "myth_bust_static"
  | "metric_case_static"
  | "process_ladder_static"
  | "opinion_hot_take_static"
  | "before_after_static"
  | "field_guide_static"
  | "carousel_static"
  | "soft_cta_authority_static";

export interface ScoutAngle {
  id: string;
  topic: string;
  whyTrending: string;
  patternId: string;
  patternName: string;
  postType: PostType;
  postTypeLabel: string;
  peerSignal?: string;
}

export interface ScoutRecommendResult {
  ok: boolean;
  angles: ScoutAngle[];
  source?: string;
  refreshed?: boolean;
  peerPostsConsidered?: number;
  error?: string;
  message?: string;
}

export type ConnectorLevel = "OK" | "DEGRADED" | "FAIL";

export interface ConnectorStatus {
  id: string;
  label: string;
  status: ConnectorLevel;
  summary: string;
  fix?: string;
}

export interface FullHealthReport {
  ok: boolean;
  overall: ConnectorLevel;
  overallAll?: ConnectorLevel;
  pill: string;
  checkedAt?: string;
  connectors?: ConnectorStatus[];
  publish?: {
    canLiveAyrshare?: boolean;
    canLiveLocalLinkedIn?: boolean;
    linkedInTokenKind?: string;
    blockers?: string[];
  };
  error?: string;
  message?: string;
}

export type RunMode = "text" | "images" | "publish";

export type GeneratorEngine = "local" | "third_party" | "hybrid";

export type PublishVia =
  | "taplio"
  | "linkedin_local"
  | "none"
  | "auto"
  | "local"
  | "ayrshare";

export interface PostTypeOption {
  id: PostType;
  label: string;
  description: string;
  mapped_pattern_ids?: string[];
  required_inputs?: string[];
  output_focus?: string;
  agent?: string;
  expectedImageCount?: number;
}

export interface GenerateInputs {
  audience?: string;
  offer?: string;
  proofMetric?: string;
  ctaPreference?: string;
  metrics?: string[];
  lane?: string;
  slideCount?: number;
  extraContext?: string;
  [key: string]: unknown;
}

export type FieldSource = "ai" | "user" | "mixed";

export interface GeneratedFields {
  topic: string;
  offer: string;
  audience: string;
  proof_metric: string;
  cta_preference: string;
  source: FieldSource;
  rationale?: string;
}

export interface CarouselSlide {
  slideNumber: number;
  headline: string;
  body: string;
  visualNote: string;
  wordBudget?: string;
}

export interface GeneratedImage {
  path: string;
  url?: string;
  width?: number;
  height?: number;
  role?: string;
  slideIndex?: number;
  slide_index?: number;
  prompt?: string;
}

export interface PublishSetupHints {
  envFile?: string;
  envLines?: string[];
  links?: Array<{ label: string; href: string }>;
  afterSave?: string;
  lastResort?: string;
}

export interface PublishResult {
  ok: boolean;
  dryRun?: boolean;
  mode?: "download" | "taplio" | "ayrshare" | "linkedin_local" | string;
  url?: string | null;
  postUrl?: string | null;
  linkedin_post_url?: string | null;
  linkedin_post_id?: string | null;
  id?: string | null;
  message?: string;
  error?: string;
  agentRan?: string;
  warnings?: string[];
  freePlanWatermark?: boolean;
  setupHints?: PublishSetupHints;
  paths?: {
    caption?: string;
    package?: string;
    images?: string[];
    jobId?: string;
  };
  manifest?: Record<string, unknown>;
  upload_results?: Array<{
    localPath: string;
    ok: boolean;
    dryRun?: boolean;
    skipped?: boolean;
    skipReason?: string;
    error?: string;
    publicUrl?: string;
  }>;
  requestPayload?: Record<string, unknown>;
}

export interface LinkedInStaticPostPackage {
  postType: PostType;
  topic: string;
  patternIdsUsed: string[];
  hook: string;
  caption: string;
  firstComment: string;
  hashtags: string[];
  cta: {
    inPost: string;
    firstComment?: string;
    softVsHard: "soft" | "hard" | "none";
  };
  media: {
    format: string;
    aspectRatio: string;
    recommendedSizePx: string;
    fileType: string;
    safeMarginNotes?: string;
  };
  visualBrief: {
    concept: string;
    composition: string;
    typography: string;
    colorDirection: string;
    mustInclude: string[];
    mustAvoid: string[];
    altText: string;
  };
  carouselSlides?: CarouselSlide[];
  generated_images?: GeneratedImage[];
  generated_fields?: GeneratedFields;
  publishDetails: {
    suggestedDayparts: string[];
    timezoneHint: string;
    employeeAmplificationNote: string;
    linkPlacement: "in_post" | "first_comment" | "none";
    linkUrl?: string;
    mentionSuggestions: string[];
    accessibilityChecklist: string[];
    characterCount: number;
    estimatedReadSeconds: number;
  };
  brandVoiceNotes: string[];
  originalityNotes: string[];
  minuteDetails: {
    lineBreaksStrategy: string;
    emojiPolicy: string;
    punctuationStyle: string;
    spellingLocale: string;
    followUpCommentIdeas: string[];
  };
  qualityChecklist?: Array<{ item: string; passed: boolean; note?: string }>;
  complianceNotes?: string;
  audienceSegment?: string;
  suggestedPostingWindow?: string;
}

export interface CriticDimension {
  score: number;
  notes: string;
}

export interface CriticReport {
  passed: boolean;
  averageScore: number;
  dimensions: {
    hookStrength: CriticDimension;
    betaWorksVoiceFit: CriticDimension;
    linkedInStaticSuitability: CriticDimension;
    originalityVsScouted: CriticDimension;
    completenessOfMinuteDetails: CriticDimension;
  };
  revisionRequests: string[];
  summary: string;
}

export interface GenerateResult {
  ok: boolean;
  dryRun: boolean;
  postType: PostType;
  topic: string;
  generated_fields: GeneratedFields;
  package: LinkedInStaticPostPackage;
  criticFinal: CriticReport;
  loopsRun: number;
  agentRan?: string;
  history?: unknown[];
  /** Non-fatal critic/polish notes when generation still succeeded. */
  warnings?: string[];
  generatedImages?: GeneratedImage[];
  generated_images?: GeneratedImage[];
  publishResult?: PublishResult;
  linkedin_post_url?: string | null;
  linkedin_post_id?: string | null;
  agentsInvolved?: {
    fields?: string;
    copy: string;
    image?: string;
    publish?: string;
  };
  imageLoopsRun?: number;
  loops?: {
    fields?: number;
    copy: number;
    image?: number;
    publish?: number;
  };
  expectedImageCount?: number;
  meta: {
    provider: string;
    model?: string;
    briefLoaded: boolean;
    patternsLoaded: boolean;
    patternIdsMapped: string[];
    generatedAt: string;
    mock?: boolean;
    copyMode?: string;
    generateImages?: boolean;
    publish?: boolean;
    fieldsSource?: FieldSource;
    generatorEngine?: GeneratorEngine;
    effectiveCopyEngine?: GeneratorEngine;
    publishVia?: PublishVia;
    thirdPartyProvider?: string;
    copyFallbackFrom?: string;
    copyFallbackReason?: string;
    imageProvider?: string;
    imageJobId?: string;
    canvaDesign?: CanvaDesignMeta;
  };
  canvaDesign?: CanvaDesignMeta;
}

export interface CanvaDesignMeta {
  provider: "canva_mcp";
  briefPath: string;
  briefUrl: string;
  jobId: string;
  cursorPrompt: string;
  canvaPrompt?: string;
  designType?: string;
  placeholderImages?: boolean;
  restAttempted?: boolean;
  mcpLive?: boolean;
  designId?: string;
  designUrl?: string;
  mcpChecklist?: string[];
  mcpToolArgs?: Record<string, unknown>;
}

export interface GenerateApiError {
  error?: string;
  code?: string;
  message?: string;
  detail?: string;
  suggestedAction?: {
    label: string;
    generatorEngine?: GeneratorEngine;
    publishVia?: PublishVia;
  };
}

/** Preflight image count for the selected post type (before generate). */
export function expectedImageCountFor(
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

export function resolveImageSrc(img: GeneratedImage): string | null {
  if (img.url && !img.url.startsWith("file:")) {
    if (img.url.startsWith("/")) return img.url;
    if (img.url.startsWith("http://") || img.url.startsWith("https://")) {
      return img.url;
    }
  }
  if (!img.path) return null;
  const p = img.path.replace(/\\/g, "/");
  if (p.startsWith("/output/") || p.startsWith("/generated/")) return p;
  if (p.includes("output/images/")) {
    const idx = p.indexOf("output/images/");
    return `/${p.slice(idx)}`;
  }
  if (p.startsWith("output/")) return `/${p}`;
  return `/output/images/${p.replace(/^\/+/, "")}`;
}

export function collectImages(result: GenerateResult): GeneratedImage[] {
  return (
    result.generatedImages ??
    result.generated_images ??
    result.package.generated_images ??
    []
  );
}

export function publishUrlFrom(result: GenerateResult): string | null {
  const pr = result.publishResult;
  return (
    result.linkedin_post_url ||
    pr?.linkedin_post_url ||
    pr?.postUrl ||
    pr?.url ||
    null
  );
}

export const DEFAULT_POST_TYPES: PostTypeOption[] = [
  {
    id: "myth_bust_static",
    label: "Myth bust",
    description: "Debunk a common industry myth with a sharp static visual.",
    agent: "MythBustSpecialist",
    expectedImageCount: 1,
  },
  {
    id: "metric_case_static",
    label: "Metric case",
    description: "Outcome sandwich — problem, metric proof, next step.",
    agent: "MetricCaseSpecialist",
    expectedImageCount: 1,
  },
  {
    id: "process_ladder_static",
    label: "Process ladder",
    description: "Stepwise delivery framework as a clean static graphic.",
    agent: "ProcessLadderSpecialist",
    expectedImageCount: 1,
  },
  {
    id: "opinion_hot_take_static",
    label: "Hot take",
    description: "Operator opinion that earns attention without clickbait.",
    agent: "OpinionHotTakeSpecialist",
    expectedImageCount: 1,
  },
  {
    id: "before_after_static",
    label: "Before / after",
    description: "Contrast proof of a product or brand transformation.",
    agent: "BeforeAfterSpecialist",
    expectedImageCount: 2,
  },
  {
    id: "field_guide_static",
    label: "Field guide",
    description: "Define a term or playbook slice founders can use today.",
    agent: "FieldGuideSpecialist",
    expectedImageCount: 1,
  },
  {
    id: "carousel_static",
    label: "Carousel",
    description: "Multi-slide document brief for LinkedIn carousel/PDF.",
    agent: "CarouselStaticSpecialist",
    expectedImageCount: 5,
  },
  {
    id: "soft_cta_authority_static",
    label: "Soft CTA",
    description: "Authority post that ends with a quiet invitation.",
    agent: "SoftCtaAuthoritySpecialist",
    expectedImageCount: 1,
  },
];
