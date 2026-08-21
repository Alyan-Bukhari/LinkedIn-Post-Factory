import type { SpecialistAgent } from "../../types.js";
import { mockPackage, runSpecialistLlm } from "./_shared.js";

export const processLadderAgent: SpecialistAgent = {
  postType: "process_ladder_static",
  patternIds: ["P11", "P19", "P26"],
  description:
    "Numbered process ladder — Beta Works delivery OS as a static or short series",
  async generate(ctx) {
    if (ctx.dryRun) {
      const steps =
        ctx.inputs.steps?.length
          ? ctx.inputs.steps
          : ["Discover", "Design", "Build", "Launch"];
      return mockPackage(ctx, {
        hook: `How we ship ${ctx.topic} without agency theatre:`,
        captionBody: [
          ...steps.map((s, i) => `${i + 1}) ${s}`),
          "",
          "Each step has an exit criterion. No mystery phase named 'alignment'.",
          "Shared Linear + Slack. Weekly demos. IP stays yours.",
        ].join("\n"),
        visualConcept: "Vertical numbered ladder with four crisp rungs",
        format: "single_image",
      });
    }

    return runSpecialistLlm(ctx, "Process Ladder Static", [
      "## Specialist brief",
      "Write a numbered process ladder for LinkedIn. Prefer Beta Works Discover→Design→Build→Launch unless inputs.steps provided. Each step needs a one-line 'why it exists'. Soft CTA.",
    ]);
  },
};
