import type { SpecialistAgent } from "../../types.js";
import { mockPackage, runSpecialistLlm } from "./_shared.js";

export const beforeAfterAgent: SpecialistAgent = {
  postType: "before_after_static",
  patternIds: ["P13", "P28", "P23", "P15"],
  description:
    "Before/after static — ops hours, UX, or commerce state change without fake metrics",
  async generate(ctx) {
    if (ctx.dryRun) {
      const before =
        ctx.inputs.beforeState ||
        "Spreadsheet chaos, Slack archaeology, and a theme nobody wants to touch";
      const after =
        ctx.inputs.afterState ||
        "One owned workflow, documented handoff, and a storefront that ships changes in days";
      return mockPackage(ctx, {
        hook: `Before / after: ${ctx.topic}`,
        captionBody: [
          `Before: ${before}.`,
          `After: ${after}.`,
          "The win isn't the prettier UI — it's the hours you stop spending on coordination theatre.",
          "We build the system so your team can run it without us.",
        ].join("\n\n"),
        visualConcept: "Split before/after panel; restrained labels; one craft detail on the After side",
      });
    }

    return runSpecialistLlm(ctx, "Before After Static", [
      "## Specialist brief",
      "Write a before/after LinkedIn static. Clear before state, clear after state, operator implication, soft CTA. No invented % unless provided in inputs.metrics.",
      "On-image visualHeadline must be a punchy ALL-CAPS line derived from the hook (≤8 words) — NEVER generic labels like 'Before — messy state' or 'After — wired state'.",
      "visualBrief.concept / composition must describe a CAPTION-SPECIFIC metaphor (e.g. slide-deck clutter → one live sticky craft detail) with clarity-from-chaos cyan depth — not a blank split panel with only labels.",
    ]);
  },
};
