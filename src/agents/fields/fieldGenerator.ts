import { z } from "zod";
import { getConfig, hasCraftLlmCredentials } from "../../config.js";
import {
  optionalStringField,
  stringField,
} from "../../lib/coerceStringField.js";
import {
  formatBriefForPrompt,
  formatPatternsForPrompt,
  selectPatternsByIds,
} from "../../loaders/dataLoader.js";
import { generateStructured } from "../../llm.js";
import type { BrandBrief, PatternEntry, PostType } from "../../types.js";
import {
  GeneratedFieldsSchema,
  type FieldSource,
  type GeneratedFields,
} from "../../types.js";
import { getSpecialist } from "../registry.js";

export const FieldGeneratorInputSchema = z.object({
  postType: z.string(),
  seedTopic: z.string().optional(),
  /** When true, run a light critic pass once after draft fields. */
  critique: z.boolean().optional().default(true),
  dryRun: z.boolean().optional(),
});

export type FieldGeneratorInput = z.infer<typeof FieldGeneratorInputSchema>;

export const FieldGeneratorOutputSchema = GeneratedFieldsSchema.extend({
  rationale: z.string().optional(),
});

export type FieldGeneratorOutput = z.infer<typeof FieldGeneratorOutputSchema>;

const LlmFieldsSchema = z.object({
  topic: stringField(3),
  offer: stringField(3),
  audience: stringField(3),
  proof_metric: stringField(2),
  cta_preference: stringField(3),
  rationale: optionalStringField(),
});

const CriticFieldsSchema = z.object({
  topic: stringField(3),
  offer: stringField(3),
  audience: stringField(3),
  proof_metric: stringField(2),
  cta_preference: stringField(3),
  notes: optionalStringField(),
  improved: z.boolean(),
});

/** Beta Works–flavored defaults per post type for DRY_RUN / no-LLM. */
export function mockFieldsForPostType(
  postType: PostType,
  seedTopic?: string,
  brief?: BrandBrief,
): FieldGeneratorOutput {
  const brand = brief?.brand.name ?? "Beta Works";
  const icp =
    brief?.icp ??
    "Founders and operators who want senior execution without agency theater";
  const defaultOffer =
    brief?.ctaDefaults?.[1] ??
    brief?.ctaDefaults?.[0] ??
    "Ask for a 24h plan + rough quote";
  const seed = seedTopic?.trim();

  const byType: Record<PostType, Omit<FieldGeneratorOutput, "source">> = {
    myth_bust_static: {
      topic:
        seed ||
        "You need a big agency bench to ship a serious product",
      offer: defaultOffer,
      audience: "Founders evaluating agencies vs a senior product studio",
      proof_metric: "Senior squad ships in weeks, not quarters",
      cta_preference: "soft_reply",
      rationale:
        "Myth-bust angle challenges headcount theatre; proof stays qualitative. Soft CTA: ask what they'd cut from their stack (metadata only — not caption body).",
    },
    metric_case_static: {
      topic:
        seed ||
        "Shopify rebuild that stopped leaking conversion on mobile checkout",
      offer: "Clarity call on the bottleneck — then 24h plan + rough quote",
      audience: "Commerce / DTC operators hiring for proven shipping",
      proof_metric: "Illustrative: checkout friction cut in one build sprint",
      cta_preference: "soft_comment_metrics",
      rationale:
        "Metric case needs a concrete outcome sandwich without inventing client numbers. Soft CTA: comment 'metrics' (metadata only).",
    },
    process_ladder_static: {
      topic:
        seed ||
        "How we ship Discover → Design → Build → Launch without theatre",
      offer: defaultOffer,
      audience: icp,
      proof_metric: "Plan + rough quote in ~24h; demos on a weekly cadence",
      cta_preference: "soft_reply_process",
      rationale:
        "Process ladder names the OS; proof is ritual speed, not vanity KPIs. Soft CTA: reply where process breaks (metadata only).",
    },
    opinion_hot_take_static: {
      topic:
        seed ||
        "Agency decks are a tax on shipping — scars beat slides",
      offer: "Start a project when you're done buying theatre",
      audience: "Builders tired of PM layers wrapping juniors",
      proof_metric: "Quietly fast: senior-only (6+ yrs) remote squads",
      cta_preference: "soft_pov",
      rationale:
        "Hot take needs operator vernacular + specific, non-hype proof. Soft CTA: disagree with a stack detail (metadata only).",
    },
    before_after_static: {
      topic:
        seed ||
        "From slide-deck roadmap to a wired product OS in six weeks",
      offer: defaultOffer,
      audience: "Ops leads stuck between agency theatre and DIY chaos",
      proof_metric: "Before: ceremony. After: Linear + weekly demos — weeks not quarters",
      cta_preference: "soft_share_before",
      rationale:
        "Before/after needs contrast states tied to Beta Works delivery OS. Soft CTA: share your before constraint (metadata only).",
    },
    field_guide_static: {
      topic:
        seed ||
        "What 'senior-only product studio' actually means (and doesn't)",
      offer: "Field notes + 24h plan if the definition fits",
      audience: "Founders comparing studio vs agency vs freelancers",
      proof_metric: "One team for design + eng; handoff-ready, not lock-in",
      cta_preference: "soft_comment_guide",
      rationale:
        "Field guide defines a term founders misuse; CTA stays teachable. Soft CTA: comment 'guide' (metadata only).",
    },
    carousel_static: {
      topic:
        seed ||
        "How we ship Shopify → Next without turning it into a rebrand circus",
      offer: defaultOffer,
      audience: "Ecommerce teams planning a headless or hybrid move",
      proof_metric: "One idea per slide; real UI / process beats stock theatre",
      cta_preference: "soft_end_slide",
      rationale:
        "Carousel needs a multi-beat education arc with a quiet last-slide ask. Soft CTA preference is metadata — caption uses offer, not this string.",
    },
    soft_cta_authority_static: {
      topic:
        seed ||
        `${brand}: when to hire a senior studio instead of another agency pitch`,
      offer: defaultOffer,
      audience: icp,
      proof_metric: "24h response; remote across 18+ countries; outcomes over deliverables",
      cta_preference: "soft_authority",
      rationale:
        "Authority post leads with trust; offer is clear without hard sell. Soft CTA preference is metadata only.",
    },
  };

  const base = byType[postType] ?? byType.myth_bust_static;
  return { ...base, source: "ai" };
}

function systemPrompt(): string {
  return [
    "You are the Field Generator agent inside Beta Works' LinkedIn Post Factory.",
    "Propose five concrete fields used by copy specialists, image prompts, and publish metadata:",
    "topic, offer, audience, proof_metric, cta_preference.",
    "Voice: quietly fast, anti agency theater, outcomes over deliverables, British spelling.",
    "Never invent named client metrics or awards. Prefer qualitative / anonymized proof.",
    "Never confuse Beta Works with Betaworks VC.",
    "Fields must be specific enough to drive a full LinkedIn static package — not generic placeholders.",
  ].join(" ");
}

function buildPrompt(opts: {
  postType: PostType;
  seedTopic?: string;
  brief: BrandBrief;
  patterns: PatternEntry[];
}): string {
  return [
    `## Post type\n${opts.postType}`,
    opts.seedTopic?.trim()
      ? `## Seed topic / angle (honour if useful; sharpen if vague)\n${opts.seedTopic.trim()}`
      : "## Seed topic\nNone — invent a sharp Beta Works angle for this post type.",
    `## Brand brief\n${formatBriefForPrompt(opts.brief)}`,
    `## Pattern structure cues (inspiration only)\n${formatPatternsForPrompt(opts.patterns)}`,
    "",
    "## Output rules",
    "- topic: the post angle / hook premise (not a caption).",
    "- offer: what Beta Works invites next (24h plan, clarity call, etc.).",
    "- audience: who this post is for (ICP slice).",
    "- proof_metric: one concrete proof line — qualitative OK if no approved numbers.",
    "- cta_preference: soft vs hard preference + the ask wording style.",
    "- rationale: one short sentence on why this set fits the post type.",
  ].join("\n\n");
}

async function critiqueFields(opts: {
  draft: z.infer<typeof LlmFieldsSchema>;
  postType: PostType;
  brief: BrandBrief;
  dryRun: boolean;
}): Promise<z.infer<typeof LlmFieldsSchema>> {
  if (opts.dryRun) {
    // Light mock critic: tighten proof if too vague.
    const proof = opts.draft.proof_metric.toLowerCase();
    if (proof.includes("best") || proof.length < 12) {
      return {
        ...opts.draft,
        proof_metric: "Senior squad ships in weeks, not quarters",
        rationale: `${opts.draft.rationale ?? ""} Critic: sharpened proof specificity.`.trim(),
      };
    }
    return opts.draft;
  }

  const { object } = await generateStructured({
    schema: CriticFieldsSchema,
    system:
      "You are a light critic for Beta Works LinkedIn field sets. Improve voice fit and specificity. Keep British spelling. Do not invent client metrics.",
    prompt: [
      `Post type: ${opts.postType}`,
      `Brand: ${opts.brief.brand.name} — ${opts.brief.brand.positioning}`,
      `Voice phrases: ${opts.brief.voice.phrases.join("; ")}`,
      "",
      "Draft fields:",
      JSON.stringify(opts.draft, null, 2),
      "",
      "Return improved fields if voice fit or specificity is weak; set improved=true when you change anything material.",
    ].join("\n"),
    cfg: getConfig({ dryRun: false }),
  });

  if (!object.improved) return opts.draft;
  return {
    topic: object.topic,
    offer: object.offer,
    audience: object.audience,
    proof_metric: object.proof_metric,
    cta_preference: object.cta_preference,
    rationale: object.notes || opts.draft.rationale,
  };
}

/**
 * Field Generator — proposes topic / offer / audience / proof / CTA for a post type.
 */
export async function generateFields(opts: {
  postType: PostType;
  seedTopic?: string;
  brief: BrandBrief;
  patterns?: PatternEntry[];
  dryRun?: boolean;
  critique?: boolean;
  source?: FieldSource;
}): Promise<FieldGeneratorOutput> {
  const cfg = getConfig({ dryRun: opts.dryRun });
  const dryRun = opts.dryRun ?? cfg.dryRun;
  const critique = opts.critique !== false;

  let patterns = opts.patterns ?? [];
  if (!patterns.length) {
    try {
      const specialist = getSpecialist(opts.postType);
      patterns = selectPatternsByIds(opts.patterns ?? [], specialist.patternIds);
    } catch {
      patterns = [];
    }
  }

  if (dryRun || !hasCraftLlmCredentials()) {
    const mock = mockFieldsForPostType(opts.postType, opts.seedTopic, opts.brief);
    if (critique) {
      const tightened = await critiqueFields({
        draft: {
          topic: mock.topic,
          offer: mock.offer,
          audience: mock.audience,
          proof_metric: mock.proof_metric,
          cta_preference: mock.cta_preference,
          rationale: mock.rationale,
        },
        postType: opts.postType,
        brief: opts.brief,
        dryRun: true,
      });
      return {
        ...mock,
        ...tightened,
        source: opts.source ?? "ai",
      };
    }
    return { ...mock, source: opts.source ?? "ai" };
  }

  // Prefer mapped specialist patterns when available
  let mapped = patterns;
  try {
    const specialist = getSpecialist(opts.postType);
    if (opts.patterns?.length) {
      mapped = selectPatternsByIds(opts.patterns, specialist.patternIds);
      if (!mapped.length) mapped = opts.patterns.slice(0, 3);
    }
  } catch {
    mapped = patterns.slice(0, 3);
  }

  const { object } = await generateStructured({
    schema: LlmFieldsSchema,
    system: systemPrompt(),
    prompt: buildPrompt({
      postType: opts.postType,
      seedTopic: opts.seedTopic,
      brief: opts.brief,
      patterns: mapped,
    }),
    cfg: getConfig({ dryRun: false }),
  });

  const finalDraft = critique
    ? await critiqueFields({
        draft: object,
        postType: opts.postType,
        brief: opts.brief,
        dryRun: false,
      })
    : object;

  return FieldGeneratorOutputSchema.parse({
    topic: finalDraft.topic,
    offer: finalDraft.offer,
    audience: finalDraft.audience,
    proof_metric: finalDraft.proof_metric,
    cta_preference: finalDraft.cta_preference,
    source: opts.source ?? "ai",
    rationale: finalDraft.rationale,
  });
}

export interface FieldOverrides {
  topic?: string;
  offer?: string;
  audience?: string;
  proofMetric?: string;
  proof_metric?: string;
  ctaPreference?: string;
  cta_preference?: string;
}

function nonEmpty(v?: string | null): string | undefined {
  const t = v?.trim();
  return t ? t : undefined;
}

/**
 * Merge AI fields with explicit user overrides (user wins when non-empty).
 * Sets `source` to ai | user | mixed.
 */
export function mergeGeneratedFields(
  ai: FieldGeneratorOutput | GeneratedFields,
  overrides?: FieldOverrides,
  opts?: { allFromUser?: boolean },
): GeneratedFields & { rationale?: string } {
  if (opts?.allFromUser) {
    return GeneratedFieldsSchema.parse({
      topic: nonEmpty(overrides?.topic)!,
      offer: nonEmpty(overrides?.offer)!,
      audience: nonEmpty(overrides?.audience)!,
      proof_metric: nonEmpty(overrides?.proofMetric ?? overrides?.proof_metric)!,
      cta_preference: nonEmpty(
        overrides?.ctaPreference ?? overrides?.cta_preference,
      )!,
      source: "user",
    });
  }

  const topic = nonEmpty(overrides?.topic) ?? ai.topic;
  const offer = nonEmpty(overrides?.offer) ?? ai.offer;
  const audience = nonEmpty(overrides?.audience) ?? ai.audience;
  const proof_metric =
    nonEmpty(overrides?.proofMetric ?? overrides?.proof_metric) ??
    ai.proof_metric;
  const cta_preference =
    nonEmpty(overrides?.ctaPreference ?? overrides?.cta_preference) ??
    ai.cta_preference;

  const userSet = [
    Boolean(nonEmpty(overrides?.topic)),
    Boolean(nonEmpty(overrides?.offer)),
    Boolean(nonEmpty(overrides?.audience)),
    Boolean(nonEmpty(overrides?.proofMetric ?? overrides?.proof_metric)),
    Boolean(nonEmpty(overrides?.ctaPreference ?? overrides?.cta_preference)),
  ];
  const anyUser = userSet.some(Boolean);
  const allUser = userSet.every(Boolean);
  const source: FieldSource = allUser ? "user" : anyUser ? "mixed" : "ai";

  return {
    topic,
    offer,
    audience,
    proof_metric,
    cta_preference,
    source,
    ...("rationale" in ai && ai.rationale ? { rationale: ai.rationale } : {}),
  };
}

/** True when client provided all five fields non-empty (for fieldsLocked). */
export function hasAllFieldOverrides(overrides?: FieldOverrides): boolean {
  if (!overrides) return false;
  return Boolean(
    nonEmpty(overrides.topic) &&
      nonEmpty(overrides.offer) &&
      nonEmpty(overrides.audience) &&
      nonEmpty(overrides.proofMetric ?? overrides.proof_metric) &&
      nonEmpty(overrides.ctaPreference ?? overrides.cta_preference),
  );
}

/**
 * Ensure fields exist: skip AI only when fieldsLocked + all five provided.
 * Otherwise generate, then merge user overrides.
 */
export async function ensureGeneratedFields(opts: {
  postType: PostType;
  brief: BrandBrief;
  patterns?: PatternEntry[];
  seedTopic?: string;
  overrides?: FieldOverrides;
  fieldsLocked?: boolean;
  /** When locking a set that was AI-proposed in the UI, pass "ai" or "mixed". */
  lockedSource?: FieldSource;
  dryRun?: boolean;
  critique?: boolean;
}): Promise<GeneratedFields & { rationale?: string }> {
  if (opts.fieldsLocked && hasAllFieldOverrides(opts.overrides)) {
    const locked = mergeGeneratedFields(
      {
        topic: opts.overrides!.topic!,
        offer: opts.overrides!.offer!,
        audience: opts.overrides!.audience!,
        proof_metric: (opts.overrides!.proofMetric ??
          opts.overrides!.proof_metric)!,
        cta_preference: (opts.overrides!.ctaPreference ??
          opts.overrides!.cta_preference)!,
        source: opts.lockedSource ?? "user",
      },
      opts.overrides,
      { allFromUser: true },
    );
    return {
      ...locked,
      source: opts.lockedSource ?? "user",
    };
  }

  const ai = await generateFields({
    postType: opts.postType,
    seedTopic: opts.seedTopic ?? opts.overrides?.topic,
    brief: opts.brief,
    patterns: opts.patterns,
    dryRun: opts.dryRun,
    critique: opts.critique,
  });

  return mergeGeneratedFields(ai, opts.overrides);
}

/** Apply resolved fields onto GenerateInputs for specialists. */
export function fieldsToInputs(
  fields: GeneratedFields,
  existing?: Record<string, unknown>,
): Record<string, unknown> {
  return {
    ...(existing ?? {}),
    audience: fields.audience,
    offer: fields.offer,
    proofMetric: fields.proof_metric,
    proof_metric: fields.proof_metric,
    ctaPreference: fields.cta_preference,
    cta_preference: fields.cta_preference,
    metrics: [fields.proof_metric],
    extraContext: [
      existing?.extraContext,
      `Offer / product angle: ${fields.offer}`,
      `Proof metric: ${fields.proof_metric}`,
      `CTA preference: ${fields.cta_preference}`,
      `Audience: ${fields.audience}`,
    ]
      .filter(Boolean)
      .join("\n"),
  };
}
