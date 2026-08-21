import { z } from "zod";
import { getConfig } from "../config.js";
import {
  formatBriefForPrompt,
  formatPatternsForPrompt,
} from "../loaders/dataLoader.js";
import { generateStructured } from "../llm.js";
import {
  CriticReportSchema,
  type BrandBrief,
  type CriticReport,
  type LinkedInStaticPostPackage,
  type PatternEntry,
} from "../types.js";

const CriticLlmSchema = CriticReportSchema;

function average(scores: number[]): number {
  if (scores.length === 0) return 0;
  return scores.reduce((a, b) => a + b, 0) / scores.length;
}

function heuristicCritic(
  pkg: LinkedInStaticPostPackage,
  brief: BrandBrief,
  passScore: number,
): CriticReport {
  const caption = pkg.caption ?? "";
  const hook = pkg.hook ?? "";
  const voiceHits = brief.voice.phrases.filter((p) =>
    `${hook}\n${caption}`.toLowerCase().includes(p.toLowerCase().slice(0, 12)),
  ).length;

  const hookStrength = Math.min(
    10,
    (hook.length >= 24 ? 7 : 4) + (hook.length <= 140 ? 1 : 0) + (caption.startsWith(hook) || caption.includes(hook.slice(0, 20)) ? 1 : 0),
  );
  const betaWorksVoiceFit = Math.min(10, 6 + Math.min(3, voiceHits) + (caption.includes("theatre") || caption.includes("theater") || caption.includes("quietly") ? 1 : 0));
  const linkedInStaticSuitability = Math.min(
    10,
    (caption.length > 80 && caption.length < 2200 ? 7 : 4) +
      (pkg.hashtags.length >= 2 && pkg.hashtags.length <= 4 ? 1 : 0) +
      (pkg.firstComment ? 1 : 0) +
      (pkg.media?.format ? 1 : 0),
  );
  const originalityVsScouted = pkg.originalityNotes?.length ? 8 : 6;
  const completenessOfMinuteDetails = Math.min(
    10,
    4 +
      (pkg.visualBrief?.altText ? 1 : 0) +
      (pkg.publishDetails?.suggestedDayparts?.length ? 1 : 0) +
      (pkg.minuteDetails?.spellingLocale ? 1 : 0) +
      (pkg.cta?.inPost ? 1 : 0) +
      (pkg.media?.recommendedSizePx ? 1 : 0) +
      (pkg.postType === "carousel_static"
        ? pkg.carouselSlides && pkg.carouselSlides.length >= 3
          ? 1
          : 0
        : 1),
  );

  const dimensions = {
    hookStrength: {
      score: hookStrength,
      notes: hook.length < 24 ? "Hook is thin — sharpen the first line." : "Hook length OK for LinkedIn.",
    },
    betaWorksVoiceFit: {
      score: betaWorksVoiceFit,
      notes:
        voiceHits < 1
          ? "Lean harder into Beta Works operator voice (quietly fast / anti theater) without phrase stuffing."
          : "Voice cues present; keep them sparse.",
    },
    linkedInStaticSuitability: {
      score: linkedInStaticSuitability,
      notes:
        caption.length > 2200
          ? "Caption too long for static — tighten."
          : "Scannable static shape looks workable.",
    },
    originalityVsScouted: {
      score: originalityVsScouted,
      notes: "DRY_RUN heuristic — confirm no competitor phrasing before publish.",
    },
    completenessOfMinuteDetails: {
      score: completenessOfMinuteDetails,
      notes:
        completenessOfMinuteDetails >= 8
          ? "Publish minutiae largely present."
          : "Fill missing media/alt/daypart/CTA minutiae.",
    },
  };

  const scores = Object.values(dimensions).map((d) => d.score);
  const averageScore = Number(average(scores).toFixed(2));
  const revisionRequests: string[] = [];
  for (const [key, dim] of Object.entries(dimensions)) {
    if (dim.score < passScore) {
      revisionRequests.push(`[${key}] ${dim.notes}`);
    }
  }
  if (revisionRequests.length === 0 && averageScore < passScore) {
    revisionRequests.push("Raise overall sharpness of hook and craft specificity.");
  }

  // Score bar decides pass; leftover revision notes are polish, not a hard fail.
  const passed = averageScore >= passScore;

  return {
    passed,
    averageScore,
    dimensions,
    revisionRequests:
      revisionRequests.length > 0
        ? revisionRequests
        : passed
          ? []
          : ["Minor polish: tighten line 2 and ensure British spelling throughout."],
    summary: `Heuristic critic average ${averageScore}/10 (pass≥${passScore}).`,
  };
}

export async function critiquePackage(opts: {
  pkg: LinkedInStaticPostPackage;
  brief: BrandBrief;
  patterns: PatternEntry[];
  dryRun: boolean;
  passScore?: number;
  loop: number;
}): Promise<CriticReport> {
  const cfg = getConfig();
  const passScore = opts.passScore ?? cfg.passScore;

  if (opts.dryRun) {
    const report = heuristicCritic(opts.pkg, opts.brief, passScore);
    // Ensure multi-loop: first loop always requests at least one revision
    if (opts.loop === 1) {
      return {
        ...report,
        passed: false,
        revisionRequests: [
          ...report.revisionRequests,
          "Loop 1 required revision: add one more concrete craft detail and sharpen the CTA.",
        ],
        summary: `${report.summary} Forced revision on loop 1 for dry-run multi-loop exercise.`,
      };
    }
    // Later loops can pass if scores OK
    const passed =
      report.averageScore >= passScore && report.revisionRequests.length <= 1;
    return {
      ...report,
      passed,
      revisionRequests: passed
        ? []
        : report.revisionRequests,
      summary: passed
        ? `Passed on loop ${opts.loop} (dry-run).`
        : report.summary,
    };
  }

  const dimKeys = [
    "hookStrength",
    "betaWorksVoiceFit",
    "linkedInStaticSuitability",
    "originalityVsScouted",
    "completenessOfMinuteDetails",
  ] as const;

  const beforeParse = (raw: unknown): unknown => {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return raw;
    const o = { ...(raw as Record<string, unknown>) };

    // revisionRequests: objects → strings
    if (Array.isArray(o.revisionRequests)) {
      o.revisionRequests = o.revisionRequests.map((item) => {
        if (typeof item === "string") return item;
        if (item && typeof item === "object") {
          const r = item as Record<string, unknown>;
          for (const key of ["text", "request", "note", "message", "revision"] as const) {
            if (typeof r[key] === "string" && r[key].trim()) return r[key];
          }
          try {
            return JSON.stringify(item);
          } catch {
            return String(item);
          }
        }
        return String(item ?? "");
      });
    } else if (o.revisionRequests == null) {
      o.revisionRequests = [];
    }

    // Fill missing dimensions from heuristic so Zod never sees undefined
    const heuristic = heuristicCritic(opts.pkg, opts.brief, passScore);
    const dimsIn =
      o.dimensions && typeof o.dimensions === "object" && !Array.isArray(o.dimensions)
        ? (o.dimensions as Record<string, unknown>)
        : {};
    const dimensions: Record<string, { score: number; notes: string }> = {};
    for (const key of dimKeys) {
      const row = dimsIn[key];
      if (row && typeof row === "object" && !Array.isArray(row)) {
        const r = row as Record<string, unknown>;
        const score =
          typeof r.score === "number"
            ? r.score
            : typeof r.score === "string" && Number.isFinite(Number(r.score))
              ? Number(r.score)
              : heuristic.dimensions[key].score;
        const notes =
          typeof r.notes === "string"
            ? r.notes
            : typeof r.text === "string"
              ? r.text
              : heuristic.dimensions[key].notes;
        dimensions[key] = { score, notes };
      } else if (typeof row === "number") {
        dimensions[key] = {
          score: row,
          notes: heuristic.dimensions[key].notes,
        };
      } else {
        dimensions[key] = heuristic.dimensions[key];
      }
    }
    o.dimensions = dimensions;

    if (typeof o.summary !== "string" || !o.summary.trim()) {
      o.summary = heuristic.summary;
    }
    if (typeof o.passed !== "boolean") {
      o.passed = false;
    }
    if (typeof o.averageScore !== "number") {
      const scores = dimKeys.map((k) => dimensions[k].score);
      o.averageScore = Number(average(scores).toFixed(2));
    }

    return o;
  };

  const { object } = await generateStructured({
    schema: CriticLlmSchema,
    system: [
      "You are the Critic agent for Beta Works LinkedIn static posts.",
      "Score 0–10 on: hookStrength, betaWorksVoiceFit, linkedInStaticSuitability, originalityVsScouted, completenessOfMinuteDetails.",
      "Each dimension MUST be { score: number, notes: string }.",
      "revisionRequests MUST be an array of plain strings (never objects).",
      "Patterns/examples are for originality checks — flag anything that feels copied from scouted peers.",
      "Request concrete, actionable revisions (not vague 'make it better').",
      `Pass (passed=true) if averageScore >= ${passScore} AND every dimension >= ${Math.max(6, passScore - 1.5)}.`,
      "Polish notes may still appear in revisionRequests when passed=true — they are non-blocking.",
      "Set passed=false only when average/dimensions miss the bar, or a critical publish field is missing (alt text, media specs, CTA, first comment, dayparts).",
    ].join(" "),
    prompt: [
      `## Loop\n${opts.loop}`,
      `## Pass score\n${passScore}`,
      `## Brief\n${formatBriefForPrompt(opts.brief)}`,
      `## Patterns used for originality reference (do not reward copying)\n${formatPatternsForPrompt(opts.patterns)}`,
      `## Package under review\n${JSON.stringify(opts.pkg, null, 2)}`,
      "",
      "Return JSON: { passed, averageScore, dimensions: { hookStrength, betaWorksVoiceFit, linkedInStaticSuitability, originalityVsScouted, completenessOfMinuteDetails }, revisionRequests: string[], summary }.",
    ].join("\n\n"),
    cfg: getConfig({ dryRun: false }),
    beforeParse,
  });

  // Recompute average from dimensions to avoid model arithmetic drift.
  // Score bar alone decides pass — leftover polish notes are non-blocking.
  const scores = Object.values(object.dimensions).map((d) => d.score);
  const averageScore = Number(average(scores).toFixed(2));
  const dimFloor = Math.max(6, passScore - 1.5);
  const dimsOk = scores.every((s) => s >= dimFloor);
  const passed = averageScore >= passScore && dimsOk;

  return {
    ...object,
    revisionRequests: object.revisionRequests ?? [],
    averageScore,
    passed,
  };
}

/** Schema export for sibling UI validation if needed. */
export const CriticPublicSchema = z.object({
  report: CriticReportSchema,
});
