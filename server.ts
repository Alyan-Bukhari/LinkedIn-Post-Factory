import "dotenv/config";
import cors from "cors";
import express from "express";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = __dirname;
const PORT = Number(process.env.PORT || 8787);
const IMAGES_DIR = path.join(ROOT, "output", "images");
mkdirSync(IMAGES_DIR, { recursive: true });

/** Tiny 1×1 PNG for mock image thumbnails when engine mock path is used. */
const TINY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

type PostType =
  | "myth_bust_static"
  | "metric_case_static"
  | "process_ladder_static"
  | "opinion_hot_take_static"
  | "before_after_static"
  | "field_guide_static"
  | "carousel_static"
  | "soft_cta_authority_static";

interface PostTypeOption {
  id: PostType;
  label: string;
  description: string;
  mapped_pattern_ids?: string[];
  required_inputs?: string[];
  output_focus?: string;
  agent?: string;
}

interface GenerateInputs {
  audience?: string;
  offer?: string;
  proofMetric?: string;
  ctaPreference?: string;
  metrics?: string[];
  extraContext?: string;
  [key: string]: unknown;
}

const AGENT_NAMES: Record<PostType, string> = {
  myth_bust_static: "MythBustSpecialist",
  metric_case_static: "MetricCaseSpecialist",
  process_ladder_static: "ProcessLadderSpecialist",
  opinion_hot_take_static: "OpinionHotTakeSpecialist",
  before_after_static: "BeforeAfterSpecialist",
  field_guide_static: "FieldGuideSpecialist",
  carousel_static: "CarouselStaticSpecialist",
  soft_cta_authority_static: "SoftCtaAuthoritySpecialist",
};

/** Map data-contract IDs → engine `PostType` IDs when siblings diverge. */
const DATA_ID_TO_ENGINE: Record<string, PostType> = {
  myth_bust_static: "myth_bust_static",
  metric_case_sandwich: "metric_case_static",
  metric_case_static: "metric_case_static",
  process_ladder: "process_ladder_static",
  process_ladder_static: "process_ladder_static",
  opinion_hot_take: "opinion_hot_take_static",
  opinion_hot_take_static: "opinion_hot_take_static",
  before_after_proof: "before_after_static",
  before_after_static: "before_after_static",
  field_guide_definition: "field_guide_static",
  field_guide_static: "field_guide_static",
  carousel_static: "carousel_static",
  soft_cta_authority: "soft_cta_authority_static",
  soft_cta_authority_static: "soft_cta_authority_static",
};

const FALLBACK_POST_TYPES: PostTypeOption[] = [
  {
    id: "myth_bust_static",
    label: "Myth bust",
    description: "Debunk a common industry myth with a sharp static visual.",
    mapped_pattern_ids: ["P10", "P18"],
    agent: AGENT_NAMES.myth_bust_static,
  },
  {
    id: "metric_case_static",
    label: "Metric case",
    description: "Outcome sandwich — problem, metric proof, next step.",
    mapped_pattern_ids: ["P02", "P24"],
    agent: AGENT_NAMES.metric_case_static,
  },
  {
    id: "process_ladder_static",
    label: "Process ladder",
    description: "Stepwise delivery framework as a clean static graphic.",
    mapped_pattern_ids: ["P03", "P27"],
    agent: AGENT_NAMES.process_ladder_static,
  },
  {
    id: "opinion_hot_take_static",
    label: "Hot take",
    description: "Operator opinion that earns attention without clickbait.",
    mapped_pattern_ids: ["P29"],
    agent: AGENT_NAMES.opinion_hot_take_static,
  },
  {
    id: "before_after_static",
    label: "Before / after",
    description: "Contrast proof of a product or brand transformation.",
    mapped_pattern_ids: ["P18"],
    agent: AGENT_NAMES.before_after_static,
  },
  {
    id: "field_guide_static",
    label: "Field guide",
    description: "Define a term or playbook slice founders can use today.",
    mapped_pattern_ids: ["P10"],
    agent: AGENT_NAMES.field_guide_static,
  },
  {
    id: "carousel_static",
    label: "Carousel",
    description: "Multi-slide document brief for LinkedIn carousel/PDF.",
    mapped_pattern_ids: ["P01"],
    agent: AGENT_NAMES.carousel_static,
  },
  {
    id: "soft_cta_authority_static",
    label: "Soft CTA",
    description: "Authority post that ends with a quiet invitation.",
    mapped_pattern_ids: ["P24"],
    agent: AGENT_NAMES.soft_cta_authority_static,
  },
];

type GeneratorEngine = "local" | "third_party" | "hybrid";
type PublishVia = "local" | "ayrshare" | "auto";

type GenerateFn = (req: {
  postType: PostType;
  topic?: string;
  inputs?: GenerateInputs;
  dryRun?: boolean;
  generateImages?: boolean;
  publish?: boolean;
  generatorEngine?: GeneratorEngine;
  publishVia?: PublishVia;
  fieldsLocked?: boolean;
  lockedSource?: "ai" | "user" | "mixed";
}) => Promise<unknown>;

function expectedImageCount(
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

function imageAgentLabel(postType: PostType): string {
  if (postType === "carousel_static") {
    return "ImageOrchestrator → CarouselImageAgent";
  }
  return "ImageOrchestrator → SingleImageAgent";
}

let generatePostImpl: GenerateFn | null = null;
let engineMode: "engine" | "mock" = "mock";

function loadPostTypes(): PostTypeOption[] {
  const file = path.join(ROOT, "data", "post_types.json");
  if (!existsSync(file)) return FALLBACK_POST_TYPES;

  try {
    const raw = JSON.parse(readFileSync(file, "utf8")) as
      | Array<PostTypeOption & { id: string }>
      | {
          post_types?: Array<PostTypeOption & { id: string }>;
          postTypes?: Array<PostTypeOption & { id: string }>;
          types?: Array<PostTypeOption & { id: string }>;
        };

    const list = Array.isArray(raw)
      ? raw
      : raw.post_types ?? raw.postTypes ?? raw.types ?? [];

    if (!list.length) return FALLBACK_POST_TYPES;

    const mapped = list
      .map((item) => {
        const engineId = DATA_ID_TO_ENGINE[item.id];
        if (!engineId) return null;
        return {
          id: engineId,
          label: item.label,
          description: item.description,
          mapped_pattern_ids: item.mapped_pattern_ids,
          required_inputs: item.required_inputs,
          output_focus: item.output_focus,
          agent: item.agent ?? AGENT_NAMES[engineId] ?? engineId,
        } satisfies PostTypeOption;
      })
      .filter((x): x is PostTypeOption => Boolean(x));

    // Prefer engine order; overlay data labels/descriptions
    return FALLBACK_POST_TYPES.map((fallback) => {
      const fromData = mapped.find((m) => m.id === fallback.id);
      return fromData ?? fallback;
    });
  } catch {
    return FALLBACK_POST_TYPES;
  }
}

async function mockGenerate(args: {
  postType: PostType;
  topic?: string;
  inputs?: GenerateInputs;
  dryRun?: boolean;
  generateImages?: boolean;
  publish?: boolean;
  fieldsLocked?: boolean;
}) {
  const { postType, inputs = {}, generateImages, publish } = args;
  // Prefer engine FieldGenerator when available; fall back to inline defaults.
  let generated_fields: {
    topic: string;
    offer: string;
    audience: string;
    proof_metric: string;
    cta_preference: string;
    source: "ai" | "user" | "mixed";
  };
  try {
    const fieldsMod = (await import(
      pathToFileURL(
        path.join(ROOT, "src", "agents", "fields", "fieldGenerator.ts"),
      ).href,
    )) as {
      ensureGeneratedFields: (opts: {
        postType: PostType;
        brief: { brand: { name: string }; icp: string; ctaDefaults: string[] };
        seedTopic?: string;
        overrides?: Record<string, string | undefined>;
        fieldsLocked?: boolean;
        dryRun?: boolean;
      }) => Promise<typeof generated_fields & { rationale?: string }>;
      mockFieldsForPostType: (
        postType: PostType,
        seedTopic?: string,
      ) => typeof generated_fields & { rationale?: string };
    };
    const briefMod = (await import(
      pathToFileURL(path.join(ROOT, "src", "loaders", "dataLoader.ts")).href,
    )) as { loadBrandBrief: () => Promise<{ brief: unknown }> };
    const { brief } = await briefMod.loadBrandBrief();
    generated_fields = await fieldsMod.ensureGeneratedFields({
      postType,
      brief: brief as {
        brand: { name: string };
        icp: string;
        ctaDefaults: string[];
      },
      seedTopic: args.topic,
      overrides: {
        topic: args.topic,
        offer: inputs.offer as string | undefined,
        audience: inputs.audience,
        proofMetric: inputs.proofMetric,
        ctaPreference: inputs.ctaPreference,
      },
      fieldsLocked: args.fieldsLocked,
      dryRun: true,
    });
  } catch {
    const topicFallback =
      (args.topic && args.topic.trim()) ||
      "Senior judgment beats agency theatre";
    const audience =
      inputs.audience || "Founders and operators hiring senior product squads";
    const offer =
      (inputs.offer as string) || "Ask for a 24h plan + rough quote";
    const proof =
      (inputs.proofMetric as string) ||
      inputs.metrics?.[0] ||
      "weeks, not quarters";
    const ctaPref = inputs.ctaPreference || "soft reply CTA";
    generated_fields = {
      topic: topicFallback,
      offer,
      audience,
      proof_metric: proof,
      cta_preference: ctaPref,
      source: "ai",
    };
  }

  const topic = generated_fields.topic;
  const audience = generated_fields.audience;
  const offer = generated_fields.offer;
  const proof = generated_fields.proof_metric;
  const ctaPref = generated_fields.cta_preference;
  const agentRan = AGENT_NAMES[postType] ?? postType;
  const patternIds =
    loadPostTypes().find((p) => p.id === postType)?.mapped_pattern_ids ?? ["P01"];

  const hook = `Most teams don't have a ${topic.toLowerCase()} problem. They have a theatre problem.`;
  const caption = [
    hook,
    "",
    `Here's the unglamorous version for ${audience}:`,
    "",
    `1. Name the real constraint — not the slide title.`,
    `2. Ship a thin slice that proves ${proof}.`,
    `3. Kill the ceremony that slows the next cut.`,
    "",
    "Beta Works: senior judgment, scars not slides, quietly fast.",
    "",
    ctaPref.toLowerCase().includes("hard")
      ? `CTA: ${offer}.`
      : `If this hits, reply with your stack — we'll tell you what we'd cut first.`,
  ].join("\n");

  const isCarousel = postType === "carousel_static";
  const isBeforeAfter = postType === "before_after_static";
  const loopsRun = 2;
  const imageCount = expectedImageCount(postType, inputs);

  const carouselSlides = isCarousel
    ? Array.from({ length: imageCount }, (_, i) => {
        const n = i + 1;
        if (n === 1) {
          return {
            slideNumber: 1,
            headline: "Stop the theatre",
            body: topic,
            visualNote: "Max contrast hook slide",
          };
        }
        if (n === imageCount) {
          return {
            slideNumber: n,
            headline: "Quiet next step",
            body: offer,
            visualNote: "Soft CTA, no button chrome",
          };
        }
        return {
          slideNumber: n,
          headline: n === 2 ? "The real constraint" : `Beat ${n}`,
          body:
            n === 2
              ? `Who this is for: ${audience}`
              : n === 3
                ? String(proof)
                : `One idea about ${topic}`,
          visualNote: "One idea per slide; 1080x1350",
        };
      })
    : undefined;

  let generatedImages:
    | Array<{
        path: string;
        url: string;
        width: number;
        height: number;
        role: string;
        slide_index?: number;
        prompt: string;
      }>
    | undefined;

  if (generateImages) {
    const jobId = `mock-${randomUUID().slice(0, 8)}`;
    const dir = path.join(IMAGES_DIR, jobId);
    mkdirSync(dir, { recursive: true });
    generatedImages = [];
    for (let i = 0; i < imageCount; i++) {
      const fileName = `${String(i + 1).padStart(2, "0")}.png`;
      writeFileSync(path.join(dir, fileName), TINY_PNG);
      const rel = `output/images/${jobId}/${fileName}`;
      const role = isBeforeAfter
        ? i === 0
          ? "before"
          : "after"
        : isCarousel
          ? "carousel_slide"
          : "primary";
      generatedImages.push({
        path: rel,
        url: `/${rel}`,
        width: 1200,
        height: 1200,
        role,
        slide_index: i + 1,
        prompt: `Mock placeholder — topic: ${topic}; offer: ${offer}; audience: ${audience}; proof: ${proof}; cta: ${ctaPref}`,
      });
    }
  }

  let publishResult:
    | {
        ok: boolean;
        dryRun: boolean;
        url: string | null;
        postUrl: string | null;
        linkedin_post_url: string | null;
        linkedin_post_id: string | null;
        upload_results?: unknown[];
        message?: string;
        agentRan: string;
      }
    | undefined;
  let upload_results: unknown[] | undefined;
  // Prefer real LinkedInPublisher (respects LINKEDIN_DRY_RUN) even in API mock mode.
  if (publish) {
    try {
      const { publishToLinkedIn } = (await import(
        pathToFileURL(
          path.join(ROOT, "src", "agents", "publish", "linkedinPublisher.ts"),
        ).href,
      )) as {
        publishToLinkedIn: (args: {
          package: unknown;
          images?: Array<{ path: string; altText?: string }>;
          publish: boolean;
        }) => Promise<{
          ok: boolean;
          dryRun: boolean;
          linkedin_post_id: string | null;
          linkedin_post_url: string | null;
          upload_results?: unknown[];
          error?: string;
          agentRan?: string;
        }>;
      };
      const images = (generatedImages ?? []).map((img) => ({
        path: path.join(ROOT, img.path),
        altText: `Graphic for Beta Works LinkedIn post about ${topic}`,
      }));
      const published = await publishToLinkedIn({
        package: {
          postType,
          topic,
          hook,
          caption,
          hashtags: ["ProductStudio", "BuildInPublic", "DigitalProduct", "BetaWorks"],
          visualBrief: {
            altText: `Graphic for Beta Works LinkedIn post about ${topic}`,
          },
        },
        images,
        publish: true,
      });
      const url = published.linkedin_post_url;
      upload_results = published.upload_results ?? [];
      publishResult = {
        ok: published.ok,
        dryRun: published.dryRun,
        url,
        postUrl: url,
        linkedin_post_url: url,
        linkedin_post_id: published.linkedin_post_id,
        upload_results,
        message:
          published.error ||
          (published.dryRun
            ? "LINKEDIN_DRY_RUN — payload logged; fake post URL (no live network post)."
            : undefined),
        agentRan: published.agentRan ?? "LinkedInPublisher",
      };
    } catch {
      const id = `urn:li:share:mock-${randomUUID().slice(0, 8)}`;
      const url = `https://www.linkedin.com/feed/update/${encodeURIComponent(id)}`;
      publishResult = {
        ok: true,
        dryRun: true,
        url,
        postUrl: url,
        linkedin_post_url: url,
        linkedin_post_id: id,
        upload_results: [],
        message: "Mock publish fallback — LinkedInPublisher unavailable.",
        agentRan: "LinkedInPublisher",
      };
      upload_results = [];
    }
  }

  const agentsInvolved = {
    copy: agentRan,
    ...(generateImages ? { image: imageAgentLabel(postType) } : {}),
    ...(publish ? { publish: "LinkedInPublisher" } : {}),
  };

  return {
    ok: true,
    dryRun: true,
    postType,
    topic,
    generated_fields,
    agentRan,
    loopsRun,
    expectedImageCount: imageCount,
    generatedImages,
    generated_images: generatedImages,
    publishResult,
    linkedin_post_url: publishResult?.linkedin_post_url ?? null,
    linkedin_post_id: publishResult?.linkedin_post_id ?? null,
    upload_results,
    agentsInvolved: {
      fields: "FieldGenerator",
      ...agentsInvolved,
    },
    imageLoopsRun: generateImages ? 2 : 0,
    loops: {
      fields: 1,
      copy: loopsRun,
      ...(generateImages ? { image: 2 } : {}),
      ...(publish ? { publish: 1 } : {}),
    },
    package: {
      postType,
      topic,
      generated_fields,
      patternIdsUsed: patternIds,
      hook,
      caption,
      firstComment: `Link + context stays here: ${offer}. No feed clutter.`,
      hashtags: ["ProductStudio", "BuildInPublic", "DigitalProduct", "BetaWorks"],
      cta: {
        inPost: ctaPref.toLowerCase().includes("hard")
          ? offer
          : "Reply with your stack — we'll tell you what we'd cut first",
        firstComment: offer,
        softVsHard: ctaPref.toLowerCase().includes("hard") ? "hard" : "soft",
      },
      media: {
        format: isCarousel ? "carousel_pdf" : "single_image",
        aspectRatio: isCarousel ? "4:5" : "1.91:1",
        recommendedSizePx: isCarousel ? "1080x1350" : "1200x627",
        fileType: isCarousel ? "PDF" : "PNG/JPG",
        safeMarginNotes: "Keep key type inside 80px margins; no edge-clipped logos.",
      },
      visualBrief: {
        concept: `Clarity-from-chaos premium frame; headline states the ${postType.replace(/_/g, " ")} angle.`,
        composition: isCarousel
          ? "One idea per slide: dark navy field, bold white ALL-CAPS headline top-left, cool-blue body, cyan beam accent"
          : "Square premium thought-leadership: dark moody navy/black; bold white ALL-CAPS top-left; cool-blue support bottom-left; cyan tangled lines → one clean beam; quiet Beta Works wordmark",
        typography:
          "Bold white ALL-CAPS neo-grotesk headline; smaller cool-blue support; high contrast; generous negative space",
        colorDirection:
          "Deep navy/black #050A14–#0A0E1A; electric cyan beam #00D4FF; white headline; cool-blue support; lime UI-secondary only",
        mustInclude: [
          "Hook ≤ 8 words ALL-CAPS on image",
          "Cyan clarity-from-chaos light metaphor",
          "Beta Works mark (quiet)",
          "No fake client logos",
        ],
        mustAvoid: [
          "Lime-on-black agency posters",
          "Purple gradients",
          "Stock handshake photos",
          "Generic Canva templates",
        ],
        altText: `Graphic for Beta Works LinkedIn post about ${topic}. Dark navy atmospheric background with cyan clarity beam and bold white headline.`,
      },
      carouselSlides,
      generated_images: generatedImages,
      publishDetails: {
        suggestedDayparts: ["Tue 09:00–11:00", "Thu 12:00–14:00"],
        timezoneHint: "Audience-local; default Europe/London + remote overlap",
        employeeAmplificationNote: "Founders comment with a specific stack question in first 30 minutes.",
        linkPlacement: "first_comment",
        linkUrl: "https://www.beta-works.com/",
        mentionSuggestions: [],
        accessibilityChecklist: [
          "Alt text present",
          "Contrast ≥ 4.5:1 for on-image type",
          "Caption readable without the image",
          "No colour-only meaning",
        ],
        characterCount: caption.length,
        estimatedReadSeconds: Math.max(8, Math.round(caption.split(/\s+/).length / 3)),
      },
      brandVoiceNotes: [
        "British spelling retained where natural",
        "Anti agency-theatre tone without insulting the reader",
      ],
      originalityNotes: [
        "Structure inspired by scouted patterns; copy is original to Beta Works",
      ],
      minuteDetails: {
        lineBreaksStrategy: "Short lines; blank line between beats; CTA isolated at end",
        emojiPolicy: "None in mock — keep operator-clean",
        punctuationStyle: "Em dashes sparingly; periods over exclamation",
        spellingLocale: "en-GB",
        followUpCommentIdeas: [
          "Ask what they'd cut from their current roadmap",
          "Share one shipping constraint they won't put on a slide",
        ],
      },
      qualityChecklist: [
        { item: "Hook ≤ 210 chars for preview", passed: hook.length <= 210 },
        { item: "Hashtags 3–6", passed: true },
        { item: "Visual brief complete", passed: true },
        { item: "Alt text present", passed: true },
        { item: "CTA present", passed: true },
        { item: "Pattern IDs attached", passed: patternIds.length > 0 },
      ],
      complianceNotes: "Original draft; do not paste competitor captions.",
      audienceSegment: audience,
    },
    criticFinal: {
      passed: true,
      averageScore: 8.4,
      dimensions: {
        hookStrength: { score: 8.5, notes: "Specific and anti-theatre; not clickbait." },
        betaWorksVoiceFit: { score: 8.8, notes: "Matches scars-not-slides vernacular." },
        linkedInStaticSuitability: { score: 8.2, notes: "Works as static or carousel brief." },
        originalityVsScouted: { score: 8.0, notes: "Pattern structure only; wording is new." },
        completenessOfMinuteDetails: { score: 8.5, notes: "Publish package fields filled." },
      },
      revisionRequests: [],
      summary: "Mock critic pass after 2 loops — swap to engine when generate.ts is live.",
    },
    history: [
      { loop: 1, phase: "draft" },
      { loop: 1, phase: "critique" },
      { loop: 2, phase: "revise" },
      { loop: 2, phase: "critique" },
    ],
    meta: {
      provider: "mock",
      model: "local-mock",
      briefLoaded: existsSync(path.join(ROOT, "data", "brief.json")),
      patternsLoaded: existsSync(path.join(ROOT, "data", "patterns.json")),
      patternIdsMapped: patternIds,
      generatedAt: new Date().toISOString(),
      mock: true,
      generateImages: Boolean(generateImages),
      publish: Boolean(publish),
      fieldsSource: generated_fields.source,
    },
  };
}

async function resolveGenerate(): Promise<GenerateFn> {
  if (generatePostImpl) return generatePostImpl;

  const candidates = [
    path.join(ROOT, "src", "api", "generate.ts"),
    path.join(ROOT, "src", "api", "generate.js"),
    path.join(ROOT, "dist", "api", "generate.js"),
  ];

  for (const candidate of candidates) {
    if (!existsSync(candidate)) continue;
    try {
      const mod = (await import(pathToFileURL(candidate).href)) as {
        generatePost?: GenerateFn;
        default?: GenerateFn | { generatePost?: GenerateFn };
      };
      const fn =
        mod.generatePost ||
        (typeof mod.default === "function"
          ? mod.default
          : mod.default?.generatePost);
      if (typeof fn === "function") {
        generatePostImpl = async (req) => {
          const result = (await fn(req)) as Record<string, unknown>;
          return {
            ...result,
            agentRan:
              result.agentRan ??
              AGENT_NAMES[req.postType] ??
              req.postType,
          };
        };
        engineMode = "engine";
        console.log(`[api] Wired engine: ${candidate}`);
        return generatePostImpl;
      }
    } catch (err) {
      console.warn(`[api] Failed to import ${candidate}:`, err);
    }
  }

  generatePostImpl = async (req) => mockGenerate(req);
  engineMode = "mock";
  console.log("[api] Engine not ready — using mock generatePost");
  return generatePostImpl;
}

/** Re-check for engine every request until wired. */
async function getGenerate(): Promise<GenerateFn> {
  if (engineMode === "engine" && generatePostImpl) return generatePostImpl;
  // Allow late arrival of sibling engine files
  generatePostImpl = null;
  return resolveGenerate();
}

const app = express();
app.use(cors());
app.use(express.json({ limit: "1mb" }));

// Serve generated assets for UI thumbnails (Vite proxies these paths).
app.use("/output", express.static(path.join(ROOT, "output")));
app.use("/generated", express.static(IMAGES_DIR));
app.use("/output/images", express.static(IMAGES_DIR));

app.get("/api/health", async (_req, res) => {
  await getGenerate();
  let publishReadiness: unknown = null;
  let connectors: unknown = null;
  let pill = "All systems ready";
  let overall: "OK" | "DEGRADED" | "FAIL" = "OK";
  try {
    const { getPublishReadiness } = (await import(
      pathToFileURL(path.join(ROOT, "src", "config.ts")).href,
    )) as { getPublishReadiness: () => unknown };
    publishReadiness = getPublishReadiness();
  } catch (err) {
    console.warn("[api] publish readiness unavailable", err);
  }
  try {
    const { buildFullHealth } = (await import(
      pathToFileURL(
        path.join(ROOT, "src", "lib", "connectorHealth.ts"),
      ).href,
    )) as {
      buildFullHealth: (opts?: {
        engineMode?: string;
        probeLive?: boolean;
      }) => Promise<{
        pill: string;
        overall: "OK" | "DEGRADED" | "FAIL";
        connectors: unknown;
      }>;
    };
    const full = await buildFullHealth({
      engineMode,
      probeLive: false,
    });
    pill = full.pill;
    overall = full.overall;
    connectors = full.connectors;
  } catch (err) {
    console.warn("[api] connector health unavailable", err);
  }
  const readiness = publishReadiness as {
    canLiveLocalLinkedIn?: boolean;
    canLiveAyrshare?: boolean;
  } | null;
  res.json({
    ok: true,
    engineMode,
    port: PORT,
    postTypes: loadPostTypes().map((p) => p.id),
    flags: [
      "generateImages",
      "publish",
      "generateFields",
      "fieldsLocked",
      "canvaDesign",
    ],
    imageProvider: process.env.IMAGE_PROVIDER?.trim() || "",
    ayrshareAiGenerate: process.env.AYRSHARE_AI_GENERATE?.trim() || "0",
    /** True when real OAuth token + LINKEDIN_AUTHOR_URN set and LINKEDIN_DRY_RUN=0 (not WPL cookie). */
    canLiveLocalLinkedIn: Boolean(readiness?.canLiveLocalLinkedIn),
    canLiveAyrshare: Boolean(readiness?.canLiveAyrshare),
    overall,
    pill,
    connectors,
    publishReadiness,
  });
});

/**
 * Full connector health (optional live Ayrshare /api/user probe).
 * Query: ?live=1 to probe Ayrshare (default on). ?live=0 for env-only.
 */
app.get("/api/health/full", async (req, res) => {
  await getGenerate();
  const liveParam = String(req.query.live ?? "1").toLowerCase();
  const probeLive = !["0", "false", "no", "off"].includes(liveParam);
  try {
    const { buildFullHealth } = (await import(
      pathToFileURL(
        path.join(ROOT, "src", "lib", "connectorHealth.ts"),
      ).href,
    )) as {
      buildFullHealth: (opts?: {
        engineMode?: string;
        probeLive?: boolean;
        agentNotes?: Record<string, unknown>;
      }) => Promise<unknown>;
    };
    const full = await buildFullHealth({
      engineMode,
      probeLive,
    });
    res.json(full);
  } catch (err) {
    res.status(500).json({
      ok: false,
      overall: "FAIL",
      pill: "Fix local API",
      error: "health_full_failed",
      message: err instanceof Error ? err.message : "Unknown error",
    });
  }
});

/** Load a written Canva MCP brief by image job id. */
app.get("/api/canva/brief/:jobId", (req, res) => {
  const jobId = String(req.params.jobId || "").replace(/[^a-zA-Z0-9._-]/g, "");
  if (!jobId) {
    res.status(400).json({ error: "missing_job_id" });
    return;
  }
  const briefPath = path.join(IMAGES_DIR, jobId, "canva-design-brief.json");
  if (!existsSync(briefPath)) {
    res.status(404).json({
      error: "brief_not_found",
      message: `No canva-design-brief.json for job ${jobId}. Generate with images first.`,
    });
    return;
  }
  try {
    const brief = JSON.parse(readFileSync(briefPath, "utf8")) as Record<
      string,
      unknown
    >;
    res.json({
      ok: true,
      jobId,
      briefPath: `output/images/${jobId}/canva-design-brief.json`,
      briefUrl: `/output/images/${jobId}/canva-design-brief.json`,
      promptUrl: `/output/images/${jobId}/canva-mcp-prompt.txt`,
      brief,
    });
  } catch (err) {
    res.status(500).json({
      error: "brief_read_failed",
      message: err instanceof Error ? err.message : "Unknown error",
    });
  }
});

/**
 * Build / refresh a Canva design brief from a generate package (no MCP call —
 * Express cannot invoke Cursor MCP). Returns MCP tool args for Agent chat.
 */
app.post("/api/canva/design", async (req, res) => {
  try {
    const body = req.body ?? {};
    const jobId =
      String(body.jobId ?? "").replace(/[^a-zA-Z0-9._-]/g, "") ||
      `${new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19)}_${randomUUID().slice(0, 8)}`;

    if (body.jobId && !body.package) {
      const existing = path.join(IMAGES_DIR, jobId, "canva-design-brief.json");
      if (existsSync(existing)) {
        const brief = JSON.parse(readFileSync(existing, "utf8"));
        res.json({
          ok: true,
          jobId,
          briefPath: `output/images/${jobId}/canva-design-brief.json`,
          briefUrl: `/output/images/${jobId}/canva-design-brief.json`,
          promptUrl: `/output/images/${jobId}/canva-mcp-prompt.txt`,
          brief,
          note: "Existing brief loaded. Paste cursorPrompt into Cursor Agent with Canva MCP.",
        });
        return;
      }
    }

    const pkg = body.package ?? body.pkg;
    if (!pkg || typeof pkg !== "object") {
      res.status(400).json({
        error: "package_required",
        message:
          "POST { package: <LinkedInStaticPostPackage>, jobId? } or { jobId } for an existing brief.",
      });
      return;
    }

    const { writeCanvaDesignBrief } = (await import(
      pathToFileURL(
        path.join(ROOT, "src", "agents", "images", "canvaImageAgent.ts"),
      ).href,
    )) as {
      writeCanvaDesignBrief: (opts: Record<string, unknown>) => Promise<{
        briefPath: string;
        brief: Record<string, unknown>;
        canvaDesign: Record<string, unknown>;
      }>;
    };
    const { loadAllData } = (await import(
      pathToFileURL(path.join(ROOT, "src", "loaders", "dataLoader.ts")).href,
    )) as { loadAllData: () => Promise<{ brief: unknown }> };
    const { planImageJobs } = (await import(
      pathToFileURL(
        path.join(ROOT, "src", "agents", "images", "promptBuilder.ts"),
      ).href,
    )) as { planImageJobs: (pkg: unknown) => unknown[] };
    const dimsMod = (await import(
      pathToFileURL(
        path.join(ROOT, "src", "agents", "images", "dimensions.ts"),
      ).href,
    )) as {
      resolveAspectMode: (opts: Record<string, unknown>) => string;
      dimensionsForMode: (mode: string) => { width: number; height: number };
    };

    const data = await loadAllData();
    const jobs = planImageJobs(pkg);
    const multiImage = (jobs?.length ?? 0) > 1;
    const aspectMode = dimsMod.resolveAspectMode({
      multiImage,
      recommendedSizePx: (pkg as { media?: { recommendedSizePx?: string } })
        .media?.recommendedSizePx,
      aspectRatio: (pkg as { media?: { aspectRatio?: string } }).media
        ?.aspectRatio,
    });
    const dimensions = dimsMod.dimensionsForMode(aspectMode);
    const outputDir = path.join(IMAGES_DIR, jobId);
    mkdirSync(outputDir, { recursive: true });

    const { briefPath, brief, canvaDesign } = await writeCanvaDesignBrief({
      outputDir,
      jobId,
      pkg,
      brief: data.brief,
      jobs,
      aspectMode,
      dimensions,
    });

    res.json({
      ok: true,
      jobId,
      briefPath: path.relative(ROOT, briefPath),
      briefUrl: `/output/images/${jobId}/canva-design-brief.json`,
      promptUrl: `/output/images/${jobId}/canva-mcp-prompt.txt`,
      brief,
      canvaDesign,
      note: "Brief written. Open in UI or paste cursorPrompt into Cursor Agent (user-Canva MCP). Express cannot call Canva MCP directly.",
    });
  } catch (err) {
    console.error("[api] canva/design error", err);
    res.status(500).json({
      error: "canva_design_failed",
      message: err instanceof Error ? err.message : "Unknown error",
    });
  }
});

app.get("/api/post-types", (_req, res) => {
  res.json({
    postTypes: loadPostTypes().map((p) => ({
      ...p,
      expectedImageCount: expectedImageCount(p.id),
    })),
  });
});

/**
 * Scout → 3 recommended angles from local scouting pack (+ optional light peer refresh).
 */
app.post("/api/scout/recommend", async (req, res) => {
  try {
    const body = req.body ?? {};
    const refresh = Boolean(body.refresh);
    const count =
      typeof body.count === "number" && body.count > 0
        ? Math.min(body.count, 5)
        : 3;

    const { recommendScoutAngles } = (await import(
      pathToFileURL(
        path.join(ROOT, "src", "api", "scoutRecommend.ts"),
      ).href,
    )) as {
      recommendScoutAngles: (opts?: {
        refresh?: boolean;
        count?: number;
      }) => Promise<Record<string, unknown>>;
    };

    const result = await recommendScoutAngles({ refresh, count });
    res.json(result);
  } catch (err) {
    console.error("[api] scout/recommend error", err);
    res.status(500).json({
      error: "scout_recommend_failed",
      message: err instanceof Error ? err.message : "Unknown error",
    });
  }
});

app.post("/api/generate-fields", async (req, res) => {
  try {
    const body = req.body ?? {};
    const postType = body.postType as PostType;
    const seedTopic = String(body.seedTopic ?? body.topic ?? "").trim();

    if (!postType || !AGENT_NAMES[postType]) {
      res.status(400).json({
        error: "invalid_post_type",
        message: `Unknown postType. Expected one of: ${Object.keys(AGENT_NAMES).join(", ")}`,
      });
      return;
    }

    const dryRun =
      typeof body.dryRun === "boolean"
        ? body.dryRun
        : process.env.DRY_RUN === "1" ||
          (!(
            process.env.CURSOR_API_KEY?.trim() ||
            process.env.OPENAI_API_KEY?.trim() ||
            process.env.ANTHROPIC_API_KEY?.trim()
          ));

    const { ensureGeneratedFields } = (await import(
      pathToFileURL(
        path.join(ROOT, "src", "agents", "fields", "fieldGenerator.ts"),
      ).href,
    )) as {
      ensureGeneratedFields: (opts: {
        postType: PostType;
        brief: unknown;
        patterns?: unknown[];
        seedTopic?: string;
        dryRun?: boolean;
        critique?: boolean;
      }) => Promise<Record<string, unknown>>;
    };
    const { loadAllData } = (await import(
      pathToFileURL(path.join(ROOT, "src", "loaders", "dataLoader.ts")).href,
    )) as {
      loadAllData: () => Promise<{ brief: unknown; patterns: unknown[] }>;
    };
    const data = await loadAllData();
    const fields = await ensureGeneratedFields({
      postType,
      brief: data.brief,
      patterns: data.patterns,
      seedTopic: seedTopic || undefined,
      dryRun,
      critique: body.critique !== false,
    });

    res.json({
      ok: true,
      dryRun,
      postType,
      generated_fields: fields,
      ...fields,
    });
  } catch (err) {
    console.error("[api] generate-fields error", err);
    res.status(500).json({
      error: "generate_fields_failed",
      message: err instanceof Error ? err.message : "Unknown error",
    });
  }
});

app.post("/api/generate", async (req, res) => {
  try {
    const body = req.body ?? {};
    const postType = body.postType as PostType;
    const topic = String(body.topic ?? "").trim();
    const generateImages = Boolean(body.generateImages);
    const publish = Boolean(body.publish);
    const fieldsLocked = Boolean(body.fieldsLocked);
    const lockedSource =
      body.lockedSource === "ai" ||
      body.lockedSource === "user" ||
      body.lockedSource === "mixed"
        ? (body.lockedSource as "ai" | "user" | "mixed")
        : undefined;
    const generatorEngine =
      body.generatorEngine === "local" ||
      body.generatorEngine === "third_party" ||
      body.generatorEngine === "hybrid"
        ? (body.generatorEngine as GeneratorEngine)
        : undefined;
    const publishVia =
      body.publishVia === "local" ||
      body.publishVia === "linkedin_local" ||
      body.publishVia === "taplio" ||
      body.publishVia === "none" ||
      body.publishVia === "ayrshare" ||
      body.publishVia === "auto"
        ? (body.publishVia as PublishVia)
        : undefined;

    if (!postType || !AGENT_NAMES[postType]) {
      res.status(400).json({
        error: "invalid_post_type",
        message: `Unknown postType. Expected one of: ${Object.keys(AGENT_NAMES).join(", ")}`,
      });
      return;
    }
    // Topic may be empty — Field Generator fills it in the engine pipeline.
    if (publish && !generateImages) {
      // UI always pairs publish with images; tolerate publish-only by forcing images.
      console.warn("[api] publish=true without generateImages — enabling images");
    }

    const generate = await getGenerate();
    const usesThirdParty =
      generatorEngine === "third_party" ||
      generatorEngine === "hybrid" ||
      process.env.GENERATOR_ENGINE === "third_party" ||
      process.env.GENERATOR_ENGINE === "hybrid";
    const dryRun =
      typeof body.dryRun === "boolean"
        ? body.dryRun
        : process.env.DRY_RUN === "1" ||
          (!(
            process.env.CURSOR_API_KEY?.trim() ||
            process.env.OPENAI_API_KEY?.trim() ||
            process.env.ANTHROPIC_API_KEY?.trim()
          ) &&
            !(usesThirdParty && process.env.AYRSHARE_API_KEY));

    const result = await generate({
      postType,
      topic: topic || undefined,
      inputs: body.inputs ?? {},
      dryRun,
      generateImages: generateImages || publish,
      publish,
      generatorEngine,
      publishVia,
      fieldsLocked,
      lockedSource,
    });

    res.json(result);
  } catch (err) {
    console.error("[api] generate error", err);
    const message = err instanceof Error ? err.message : "Unknown error";
    const maxPack =
      /max\s*pack/i.test(message) ||
      (err !== null &&
        typeof err === "object" &&
        "code" in err &&
        (err as { code?: string }).code === "MAX_PACK_REQUIRED");
    if (maxPack) {
      res.status(402).json({
        error: "max_pack_required",
        code: "max_pack_required",
        message:
          "Ayrshare AI generate needs Max Pack. Default is AYRSHARE_AI_GENERATE=0 (local/Cursor craft + Ayrshare publish). Keep that, or use Hybrid — Max Pack is not required for LinkedIn posting.",
        suggestedAction: {
          label: "Continue with Local generate + Ayrshare publish",
          generatorEngine: "local",
          publishVia: "ayrshare",
        },
        detail: message,
      });
      return;
    }
    res.status(500).json({
      error: "generate_failed",
      message,
    });
  }
});

app.listen(PORT, () => {
  console.log(`[api] Listening on http://127.0.0.1:${PORT} (${engineMode} until first resolve)`);
  console.log(`[api] Static images: /output/images → ${IMAGES_DIR}`);
  void resolveGenerate();
});
