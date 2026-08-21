import { z } from "zod";
import { getConfig } from "../../config.js";
import { generateStructured } from "../../llm.js";
import type { BrandBrief, LinkedInStaticPostPackage } from "../../types.js";
import { brandColorBlock } from "./promptBuilder.js";

export const ImagePromptCritiqueSchema = z.object({
  passed: z.boolean(),
  score: z.number().min(0).max(10),
  notes: z.array(z.string()),
  /** Concrete prompt edits — empty when passed. */
  refinementRequests: z.array(z.string()),
  summary: z.string(),
});

export type ImagePromptCritique = z.infer<typeof ImagePromptCritiqueSchema>;

function heuristicCritique(prompt: string, brief: BrandBrief): ImagePromptCritique {
  const notes: string[] = [];
  const refinements: string[] = [];
  let score = 7.5;

  const lower = prompt.toLowerCase();
  if (!lower.includes("beta works") && !lower.includes(brief.brand.name.toLowerCase())) {
    score -= 1;
    notes.push("Prompt should explicitly name Beta Works.");
    refinements.push("Name Beta Works clearly; never Betaworks VC.");
  }
  if (!lower.includes("original") && !lower.includes("never recreate")) {
    score -= 0.5;
    notes.push("Add originality guard against competitor lookalikes.");
    refinements.push("State: original creative only; do not mimic competitor LinkedIn creatives.");
  }
  if (prompt.length < 180) {
    score -= 1;
    notes.push("Prompt is thin — add composition and palette.");
    refinements.push("Expand composition, typography hierarchy, and brand palette hex cues.");
  }
  if (prompt.length > 3800) {
    score -= 0.5;
    notes.push("Prompt may truncate at API limits — tighten.");
    refinements.push("Cut redundant phrases; keep must-include / must-avoid and palette.");
  }

  // Prefer cyan beam DNA over forcing UI lime onto Canva ads.
  const hasCyanDna =
    lower.includes("cyan") ||
    lower.includes("#00d4ff") ||
    lower.includes("clarity from chaos") ||
    lower.includes("clarity-from-chaos") ||
    lower.includes("beam");
  const hasNavyDna =
    lower.includes("navy") ||
    lower.includes("#050a14") ||
    lower.includes("moody");
  if (!hasCyanDna) {
    score -= 0.5;
    refinements.push(
      "Lock electric cyan clarity-from-chaos beam (#00D4FF) into the visual — do not default to lime-on-black.",
    );
  }
  if (!hasNavyDna && !lower.includes("dark")) {
    score -= 0.25;
    refinements.push("Keep dark moody navy/black atmospheric background (not flat pure black).");
  }

  if (
    lower.includes("before — messy") ||
    lower.includes("after — wired") ||
    lower.includes("flat solid") ||
    (lower.includes("before") && lower.includes("messy state"))
  ) {
    score -= 2;
    notes.push("Prompt still allows flat Before/After placeholder cards.");
    refinements.push(
      "Ban generic Before/After labels. Headline must quote THIS post's hook in ALL-CAPS. Illustrate the caption metaphor with atmospheric depth (cyan filaments → beam), not a blank text card.",
    );
  }
  if (!lower.includes("depth") && !lower.includes("atmospheric") && !lower.includes("filament")) {
    score -= 0.5;
    refinements.push(
      "Require visual depth: vignette, cyan filament chaos converging into a beam, architectural corridor — not flat fill + one text line.",
    );
  }

  const passed = score >= 7 && refinements.length <= 1;
  return {
    passed,
    score: Math.max(0, Math.min(10, score)),
    notes,
    refinementRequests: passed ? [] : refinements,
    summary: passed
      ? "Image prompt looks brand-safe and specific enough to generate."
      : "Refine prompt before generation.",
  };
}

/**
 * Optional QA on an image prompt before calling the Images API.
 * Used inside the multi-loop (max 2): draft prompt → critique → optional refine → generate.
 */
export async function critiqueImagePrompt(opts: {
  prompt: string;
  pkg: LinkedInStaticPostPackage;
  brief: BrandBrief;
  dryRun: boolean;
  role: string;
}): Promise<ImagePromptCritique> {
  const cfg = getConfig({ dryRun: opts.dryRun });
  if (opts.dryRun || cfg.provider === "none") {
    return heuristicCritique(opts.prompt, opts.brief);
  }

  try {
    const { object } = await generateStructured({
      schema: ImagePromptCritiqueSchema,
      system: [
        "You are the image-prompt critic for Beta Works LinkedIn static graphics.",
        "Judge whether the prompt will produce an original, on-brand, LinkedIn-safe still.",
        "Fail if it risks copying competitor creatives, confuses Betaworks VC, or lacks palette/composition.",
        "Return concrete refinementRequests when not passed. Do not invent new post copy.",
      ].join(" "),
      prompt: [
        `Role: ${opts.role}`,
        `Post type: ${opts.pkg.postType}`,
        `Topic: ${opts.pkg.topic}`,
        brandColorBlock(opts.brief),
        `Visual brief: ${JSON.stringify(opts.pkg.visualBrief)}`,
        `Candidate image prompt:\n${opts.prompt}`,
      ].join("\n\n"),
      cfg: getConfig({ dryRun: false }),
    });
    return object;
  } catch {
    return heuristicCritique(opts.prompt, opts.brief);
  }
}

/** Max critique→refine loops for image prompts (initial + one refine). */
export const IMAGE_PROMPT_MAX_LOOPS = 2;
