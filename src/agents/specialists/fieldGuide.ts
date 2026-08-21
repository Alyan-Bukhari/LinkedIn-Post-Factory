import type { SpecialistAgent } from "../../types.js";
import { mockPackage, runSpecialistLlm } from "./_shared.js";

export const fieldGuideAgent: SpecialistAgent = {
  postType: "field_guide_static",
  patternIds: ["P35", "P12", "P20", "P22", "P30", "P05"],
  description:
    "Definitional field guide static/snippet — teach a lane concept for operators",
  async generate(ctx) {
    if (ctx.dryRun) {
      return mockPackage(ctx, {
        hook: `Field guide: ${ctx.topic}`,
        captionBody: [
          `What it is (for people who ship): a practical definition of ${ctx.topic} without vendor fog.`,
          "Anatomy: the 3–5 parts that actually matter.",
          "Pitfalls: where agencies add theatre and founders lose weeks.",
          "Checklist: decide fit in one pass — then build or walk away.",
        ].join("\n\n"),
        visualConcept: "Clean definition card with numbered anatomy list",
      });
    }

    return runSpecialistLlm(ctx, "Field Guide Static", [
      "## Specialist brief",
      "Write a definitional field-guide LinkedIn static (or teaser for a longer guide). Include: plain definition, anatomy, pitfalls, short checklist, soft CTA for deeper notes in comments.",
    ]);
  },
};
