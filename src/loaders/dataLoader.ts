import fs from "node:fs/promises";
import path from "node:path";
import { getConfig } from "../config.js";
import type { BrandBrief, PatternEntry, PostType } from "../types.js";

/** Sensible defaults when sibling data files are not yet present. */
export const DEFAULT_BRIEF: BrandBrief = {
  version: 0,
  source: "builtin-default",
  brand: {
    name: "Beta Works",
    tagline: "Engineering the future of business.",
    site: "https://www.beta-works.com/",
    linkedin: "https://www.linkedin.com/company/120904548/",
    email: "info@beta-works.com",
    positioning:
      "Senior-only remote full-stack digital product studio shipping web, mobile, Shopify, automation, and brand. Outcomes over deliverables; quietly fast; anti agency theater.",
  },
  voice: {
    tone: [
      "Confident operator/founder vernacular",
      "Slightly irreverent",
      "Concise; British spelling preferred",
    ],
    do: [
      "Lead with outcomes and craft specifics",
      "Prefer weeks not quarters",
      "Sound like a senior partner",
    ],
    dont: [
      "Agency theater / buzzword salad",
      "Invent client metrics",
      "Copy competitor text",
      "Confuse with Betaworks VC",
    ],
    phrases: [
      "not agency theater",
      "scars, not slides",
      "quietly fast",
      "outcomes over deliverables",
    ],
  },
  lanes: [
    "Web Development",
    "Mobile Development",
    "Shopify Development",
    "Automation & Ops",
    "Graphic & Brand Design",
  ],
  icp: "Ambitious founders and operators who want senior execution without agency theater.",
  ctaDefaults: [
    "Start a project",
    "Ask for a 24h plan + rough quote",
    "Reply with your stack",
  ],
  linkedinDefaults: {
    primaryChannel: "linkedin",
    preferredFormat: "static_image_or_carousel_pdf",
    hashtagStyle: "2–4 niche tags max",
    firstCommentStrategy: "Put the link in the first comment when useful",
    employeeAmplification: "Optional unique POV within 24h",
  },
  visualCues: {
    primaryBg: "#050A14",
    accent: "#E8FF47",
    text: "#FFFFFF",
    aesthetic:
      "Premium thought-leadership: dark moody navy/black; cyan clarity-from-chaos beam; bold white ALL-CAPS top-left; cool-blue support — not lime-on-black posters",
  },
};

export const DEFAULT_PATTERNS: PatternEntry[] = [
  {
    id: "P17",
    name: "Myth vs Truth / Contrarian Bust",
    structure: "1) Myth 2) Why it persists 3) Truth 4) Operator implication 5) Soft CTA",
    captionFormula: "Myth: [X]. Truth: [Y]. Here's what we do instead.",
    betaWorksAngle: "Anti-hype; senior judgment over agency theater",
  },
  {
    id: "P03",
    name: "Metric Results Case Study Frame",
    structure: "About → Problem → Solution → Results (≤3 metrics) → Stack → Soft CTA",
    captionFormula: "[Client] needed [outcome]. We [intervention]. Results: [m1] · [m2] · [m3]",
    betaWorksAngle: "Approved metrics only; anonymize until cleared",
  },
  {
    id: "P11",
    name: "Numbered Process Ladder",
    structure: "Promise → numbered steps → why each step exists → CTA",
    captionFormula: "How we ship in weeks, not quarters: 1) … 2) … 3) …",
    betaWorksAngle: "Discover → Design → Build → Launch",
  },
  {
    id: "P10",
    name: "Anti-Agency Manifesto Hook",
    structure: "Contrarian opener → lived proof → implication → soft CTA",
    captionFormula: "[Hot take]. [Why most teams get burned]. [What seniors do instead].",
    betaWorksAngle: "Scars, not slides",
  },
  {
    id: "P13",
    name: "Before/After Ops Hours Saved",
    structure: "Before chaos → after system → hours/cost implication → CTA",
    captionFormula: "Before: [pain]. After: [system]. Net: [outcome].",
    betaWorksAngle: "Automation & Ops lane",
  },
  {
    id: "P35",
    name: "Definitional field guide",
    structure: "What is X → anatomy → pitfalls → checklist → soft CTA",
    captionFormula: "What is [X] (for operators who ship)?",
    betaWorksAngle: "Lane education without fluff",
  },
  {
    id: "P01",
    name: "Hook → Problem → Proof → CTA Carousel",
    structure: "1) Hook 2) Pain 3) Framework 4) Proof 5) Soft CTA",
    captionFormula: "[Bold claim]. [Context]. [Swipe cue].",
    visualRecipe: "PDF 1080x1350; one idea/slide",
    betaWorksAngle: "Education carousels",
  },
  {
    id: "P16",
    name: "Guarantee / Offer Clarity Card",
    structure: "Offer clarity → who it's for → what you get → next step",
    captionFormula: "If you need [X], here's the clean offer.",
    betaWorksAngle: "24h plan + rough quote; soft authority CTA",
  },
];

export interface PostTypeConfig {
  id: string;
  engineId: PostType;
  label: string;
  description: string;
  mappedPatternIds: string[];
  requiredInputs: string[];
  optionalInputs: string[];
  outputFocus?: string;
}

export interface ExamplePost {
  postId: string;
  companyName?: string;
  suggestedPatternId?: string;
  headlineHook?: string;
  structureFields?: Record<string, unknown>;
  whyItWorks?: string;
  usage?: string;
}

async function readJsonIfPresent<T>(filePath: string): Promise<T | null> {
  try {
    const raw = await fs.readFile(filePath, "utf8");
    return JSON.parse(raw) as T;
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === "ENOENT") return null;
    console.warn(`[dataLoader] Failed to parse ${filePath}:`, (err as Error).message);
    return null;
  }
}

/** Data-contract IDs ↔ engine PostType (UI/server IDs). */
export const DATA_ID_TO_ENGINE: Record<string, PostType> = {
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

export function resolveEnginePostType(id: string): PostType | null {
  return DATA_ID_TO_ENGINE[id] ?? null;
}

function normalizeBrief(raw: unknown): BrandBrief | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;

  // Engine-shaped brief
  if (r.brand && typeof r.brand === "object") {
    const b = r as Partial<BrandBrief>;
    if (!b.brand?.name || !b.voice) return null;
    return {
      ...DEFAULT_BRIEF,
      ...b,
      brand: { ...DEFAULT_BRIEF.brand, ...b.brand },
      voice: {
        tone: b.voice.tone ?? DEFAULT_BRIEF.voice.tone,
        do: b.voice.do ?? DEFAULT_BRIEF.voice.do,
        dont: b.voice.dont ?? DEFAULT_BRIEF.voice.dont,
        phrases: b.voice.phrases ?? DEFAULT_BRIEF.voice.phrases,
      },
      lanes: b.lanes ?? DEFAULT_BRIEF.lanes,
      icp: b.icp ?? DEFAULT_BRIEF.icp,
      ctaDefaults: b.ctaDefaults ?? DEFAULT_BRIEF.ctaDefaults,
      linkedinDefaults: {
        ...DEFAULT_BRIEF.linkedinDefaults,
        ...(b.linkedinDefaults ?? {}),
      },
      visualCues: b.visualCues ?? DEFAULT_BRIEF.visualCues,
    };
  }

  // Sibling scouting-shaped brief (data/brief.json)
  if (typeof r.company === "string" || typeof r.tagline === "string") {
    const cues = (r.brand_visual_cues ?? {}) as Record<string, unknown>;
    const colors = (cues.color_cues ?? {}) as Record<string, string>;
    const phrases = Array.isArray(r.voice_phrases)
      ? (r.voice_phrases as string[])
      : DEFAULT_BRIEF.voice.phrases;
    const doList = Array.isArray(cues.do)
      ? (cues.do as string[])
      : DEFAULT_BRIEF.voice.do;
    const dontList = Array.isArray(cues.dont)
      ? (cues.dont as string[])
      : DEFAULT_BRIEF.voice.dont;

    return {
      version: 1,
      source: String(r.source_brief_path ?? "data/brief.json"),
      brand: {
        name: String(r.company ?? "Beta Works"),
        tagline: String(r.tagline ?? DEFAULT_BRIEF.brand.tagline),
        site: String(r.website ?? DEFAULT_BRIEF.brand.site),
        linkedin: String(r.linkedin ?? DEFAULT_BRIEF.brand.linkedin),
        email: typeof r.email === "string" ? r.email : DEFAULT_BRIEF.brand.email,
        positioning: String(r.positioning ?? DEFAULT_BRIEF.brand.positioning),
      },
      voice: {
        tone: typeof r.tone === "string" ? [r.tone] : DEFAULT_BRIEF.voice.tone,
        do: doList,
        dont: dontList,
        phrases,
      },
      lanes: Array.isArray(r.core_lanes)
        ? (r.core_lanes as string[])
        : DEFAULT_BRIEF.lanes,
      icp: String(r.icp ?? DEFAULT_BRIEF.icp),
      ctaDefaults: DEFAULT_BRIEF.ctaDefaults,
      linkedinDefaults: DEFAULT_BRIEF.linkedinDefaults,
      visualCues: {
        primaryBg: colors.primary_bg ?? DEFAULT_BRIEF.visualCues?.primaryBg,
        accent: colors.accent ?? DEFAULT_BRIEF.visualCues?.accent,
        text: colors.text ?? DEFAULT_BRIEF.visualCues?.text,
        aesthetic: String(cues.aesthetic ?? DEFAULT_BRIEF.visualCues?.aesthetic),
      },
      raw: r,
    };
  }

  return null;
}

function normalizePatterns(raw: unknown): PatternEntry[] | null {
  if (!raw || typeof raw !== "object") return null;
  const file = raw as { patterns?: unknown[] };
  const list = Array.isArray(raw)
    ? (raw as unknown[])
    : Array.isArray(file.patterns)
      ? file.patterns
      : null;
  if (!list || list.length === 0) return null;

  const out: PatternEntry[] = [];
  for (const item of list) {
    const p = item as Record<string, unknown>;
    const id = String(p.id ?? p.pattern_id ?? "");
    if (!id) continue;
    out.push({
      id,
      name: String(p.name ?? p.pattern_name ?? id),
      contentType: p.contentType
        ? String(p.contentType)
        : p.content_type
          ? String(p.content_type)
          : undefined,
      structure: String(p.structure ?? ""),
      captionFormula: p.captionFormula
        ? String(p.captionFormula)
        : p.caption_formula
          ? String(p.caption_formula)
          : undefined,
      visualRecipe: p.visualRecipe
        ? String(p.visualRecipe)
        : p.visual_recipe
          ? String(p.visual_recipe)
          : undefined,
      bestFor: p.bestFor
        ? String(p.bestFor)
        : p.best_for
          ? String(p.best_for)
          : undefined,
      recreateTips: p.recreateTips
        ? String(p.recreateTips)
        : p.recreate_tips
          ? String(p.recreate_tips)
          : undefined,
      recreateChecklist: p.recreateChecklist
        ? String(p.recreateChecklist)
        : p.recreate_checklist
          ? String(p.recreate_checklist)
          : undefined,
      bestForLanes: Array.isArray(p.best_for_lanes)
        ? (p.best_for_lanes as string[]).join(", ")
        : p.bestForLanes
          ? String(p.bestForLanes)
          : undefined,
      betaWorksAngle: p.betaWorksAngle
        ? String(p.betaWorksAngle)
        : p.beta_works_angle
          ? String(p.beta_works_angle)
          : undefined,
      exampleCompanies: Array.isArray(p.example_companies)
        ? (p.example_companies as string[]).join("; ")
        : p.exampleCompanies
          ? String(p.exampleCompanies)
          : undefined,
      staticLinkedInSuitable:
        typeof p.static_linkedin_suitable === "boolean"
          ? p.static_linkedin_suitable
          : typeof p.staticLinkedInSuitable === "boolean"
            ? p.staticLinkedInSuitable
            : undefined,
    });
  }
  return out.length ? out : null;
}

function normalizePostTypes(raw: unknown): PostTypeConfig[] | null {
  if (!raw || typeof raw !== "object") return null;
  const file = raw as {
    post_types?: unknown[];
    postTypes?: unknown[];
    types?: unknown[];
  };
  const list = Array.isArray(raw)
    ? (raw as unknown[])
    : file.post_types ?? file.postTypes ?? file.types;
  if (!Array.isArray(list) || list.length === 0) return null;

  const out: PostTypeConfig[] = [];
  for (const item of list) {
    const p = item as Record<string, unknown>;
    const id = String(p.id ?? "");
    const engineId = resolveEnginePostType(id);
    if (!engineId) continue;
    out.push({
      id,
      engineId,
      label: String(p.label ?? engineId),
      description: String(p.description ?? ""),
      mappedPatternIds: Array.isArray(p.mapped_pattern_ids)
        ? (p.mapped_pattern_ids as string[])
        : Array.isArray(p.mappedPatternIds)
          ? (p.mappedPatternIds as string[])
          : [],
      requiredInputs: Array.isArray(p.required_inputs)
        ? (p.required_inputs as string[])
        : [],
      optionalInputs: Array.isArray(p.optional_inputs)
        ? (p.optional_inputs as string[])
        : [],
      outputFocus: p.output_focus ? String(p.output_focus) : undefined,
    });
  }
  return out.length ? out : null;
}

function normalizeExamples(raw: unknown): ExamplePost[] | null {
  if (!raw || typeof raw !== "object") return null;
  const file = raw as { posts?: unknown[] };
  const list = Array.isArray(file.posts) ? file.posts : Array.isArray(raw) ? raw : null;
  if (!list) return null;
  return list.map((item) => {
    const p = item as Record<string, unknown>;
    return {
      postId: String(p.post_id ?? p.postId ?? ""),
      companyName: p.company_name ? String(p.company_name) : undefined,
      suggestedPatternId: p.suggested_pattern_id
        ? String(p.suggested_pattern_id)
        : undefined,
      headlineHook: p.headline_hook ? String(p.headline_hook) : undefined,
      structureFields: (p.structure_fields as Record<string, unknown>) ?? undefined,
      whyItWorks: p.why_it_works ? String(p.why_it_works) : undefined,
      usage: p.usage ? String(p.usage) : undefined,
    };
  });
}

export async function loadBrandBrief(dataDir?: string): Promise<{
  brief: BrandBrief;
  loaded: boolean;
}> {
  const dir = dataDir ?? getConfig().dataDir;
  const filePath = path.join(dir, "brief.json");
  const raw = await readJsonIfPresent<unknown>(filePath);
  const brief = normalizeBrief(raw);
  if (brief) return { brief, loaded: true };
  return { brief: DEFAULT_BRIEF, loaded: false };
}

export async function loadPatterns(dataDir?: string): Promise<{
  patterns: PatternEntry[];
  loaded: boolean;
}> {
  const dir = dataDir ?? getConfig().dataDir;
  const filePath = path.join(dir, "patterns.json");
  const raw = await readJsonIfPresent<unknown>(filePath);
  const patterns = normalizePatterns(raw);
  if (patterns) return { patterns, loaded: true };
  return { patterns: DEFAULT_PATTERNS, loaded: false };
}

export async function loadPostTypeConfigs(dataDir?: string): Promise<{
  postTypes: PostTypeConfig[];
  loaded: boolean;
}> {
  const dir = dataDir ?? getConfig().dataDir;
  const filePath = path.join(dir, "post_types.json");
  const raw = await readJsonIfPresent<unknown>(filePath);
  const postTypes = normalizePostTypes(raw);
  if (postTypes) return { postTypes, loaded: true };
  return { postTypes: [], loaded: false };
}

export async function loadExamplePosts(dataDir?: string): Promise<{
  examples: ExamplePost[];
  loaded: boolean;
}> {
  const dir = dataDir ?? getConfig().dataDir;
  const filePath = path.join(dir, "example_posts.json");
  const raw = await readJsonIfPresent<unknown>(filePath);
  const examples = normalizeExamples(raw);
  if (examples) return { examples, loaded: true };
  return { examples: [], loaded: false };
}

export interface LoadedData {
  brief: BrandBrief;
  patterns: PatternEntry[];
  postTypes: PostTypeConfig[];
  examples: ExamplePost[];
  briefLoaded: boolean;
  patternsLoaded: boolean;
  postTypesLoaded: boolean;
  examplesLoaded: boolean;
  dataDir: string;
}

export async function loadAllData(dataDir?: string): Promise<LoadedData> {
  const dir = dataDir ?? getConfig().dataDir;
  const [briefRes, patternsRes, postTypesRes, examplesRes] = await Promise.all([
    loadBrandBrief(dir),
    loadPatterns(dir),
    loadPostTypeConfigs(dir),
    loadExamplePosts(dir),
  ]);
  return {
    brief: briefRes.brief,
    patterns: patternsRes.patterns,
    postTypes: postTypesRes.postTypes,
    examples: examplesRes.examples,
    briefLoaded: briefRes.loaded,
    patternsLoaded: patternsRes.loaded,
    postTypesLoaded: postTypesRes.loaded,
    examplesLoaded: examplesRes.loaded,
    dataDir: dir,
  };
}

export function selectPatternsByIds(
  all: PatternEntry[],
  ids: string[],
): PatternEntry[] {
  const map = new Map(all.map((p) => [p.id, p]));
  const selected = ids.map((id) => map.get(id)).filter(Boolean) as PatternEntry[];
  if (selected.length > 0) return selected;
  return ids.map((id) => ({
    id,
    name: id,
    structure: "Use as structural inspiration only — never copy competitor text.",
  }));
}

export function selectFewShots(
  examples: ExamplePost[],
  patternIds: string[],
  limit = 2,
): ExamplePost[] {
  const set = new Set(patternIds);
  const matched = examples.filter(
    (e) => e.suggestedPatternId && set.has(e.suggestedPatternId),
  );
  return (matched.length ? matched : examples).slice(0, limit);
}

export function formatPatternsForPrompt(patterns: PatternEntry[]): string {
  return patterns
    .map((p) => {
      const bits = [
        `ID: ${p.id}`,
        `Name: ${p.name}`,
        p.structure ? `Structure: ${p.structure}` : "",
        p.captionFormula
          ? `Caption formula (inspire, don't copy): ${p.captionFormula}`
          : "",
        p.visualRecipe ? `Visual recipe: ${p.visualRecipe}` : "",
        p.betaWorksAngle ? `Beta Works angle: ${p.betaWorksAngle}` : "",
        p.recreateTips ? `Recreate tips: ${p.recreateTips}` : "",
        p.recreateChecklist ? `Recreate checklist: ${p.recreateChecklist}` : "",
      ].filter(Boolean);
      return bits.join("\n");
    })
    .join("\n\n---\n\n");
}

export function formatBriefForPrompt(brief: BrandBrief): string {
  return [
    `Brand: ${brief.brand.name}`,
    `Tagline: ${brief.brand.tagline}`,
    `Positioning: ${brief.brand.positioning}`,
    `ICP: ${brief.icp}`,
    `Lanes: ${brief.lanes.join("; ")}`,
    `Tone: ${brief.voice.tone.join("; ")}`,
    `Do: ${brief.voice.do.join("; ")}`,
    `Don't: ${brief.voice.dont.join("; ")}`,
    `Signature phrases (use sparingly): ${brief.voice.phrases.join("; ")}`,
    `Default CTAs: ${brief.ctaDefaults.join("; ")}`,
    brief.visualCues
      ? `Visual cues: ${JSON.stringify(brief.visualCues)}`
      : "",
    `LinkedIn defaults: ${JSON.stringify(brief.linkedinDefaults)}`,
    "Never confuse with Betaworks (VC).",
  ]
    .filter(Boolean)
    .join("\n");
}

export function formatExamplesForPrompt(examples: ExamplePost[]): string {
  if (!examples.length) return "(none loaded)";
  return examples
    .map((e) =>
      [
        `Example ${e.postId} (${e.companyName ?? "peer"}) pattern=${e.suggestedPatternId}`,
        `Hook shape: ${e.headlineHook ?? ""}`,
        `Structure fields: ${JSON.stringify(e.structureFields ?? {})}`,
        `Why it works: ${e.whyItWorks ?? ""}`,
        `USAGE: ${e.usage ?? "structure_only_few_shot — rewrite; never copy verbatim"}`,
      ].join("\n"),
    )
    .join("\n\n---\n\n");
}
