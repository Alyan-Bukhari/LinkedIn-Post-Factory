import type { SpecialistAgent } from "../../types.js";
import { mockPackage, runSpecialistLlm } from "./_shared.js";

export const opinionHotTakeAgent: SpecialistAgent = {
  postType: "opinion_hot_take_static",
  patternIds: ["P10", "P06", "P36"],
  description:
    "Opinion / hot-take static — manifesto energy without empty provocation",
  async generate(ctx) {
    if (ctx.dryRun) {
      return mockPackage(ctx, {
        hook: `Hot take on ${ctx.topic}: speed without seniors is just expensive rework.`,
        captionBody: [
          "Founders don't burn budget on tools. They burn it on handoffs.",
          "Design throws a Figma. Engineering 'interprets'. PM writes a status novel.",
          "We'd rather be quietly fast: one squad, scars not slides, outcomes over deliverables.",
          "If that sounds harsh, ask what your last quarter of 'alignment' actually shipped.",
        ].join("\n\n"),
        visualConcept: "Typographic poster: one sentence, high contrast, no stock photo",
      });
    }

    return runSpecialistLlm(ctx, "Opinion Hot Take Static", [
      "## Specialist brief",
      "Write a LinkedIn hot take / POV static. Provocative but earned. Metaphor or lived operator insight → product implication → soft CTA. Avoid empty contrarian bait.",
    ]);
  },
};
