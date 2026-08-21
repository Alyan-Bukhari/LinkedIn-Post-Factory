import { resolveEnginePostType } from "../loaders/dataLoader.js";
import type { PostType, SpecialistAgent } from "../types.js";
import { mythBustAgent } from "./specialists/mythBust.js";
import { metricCaseAgent } from "./specialists/metricCase.js";
import { processLadderAgent } from "./specialists/processLadder.js";
import { opinionHotTakeAgent } from "./specialists/opinionHotTake.js";
import { beforeAfterAgent } from "./specialists/beforeAfter.js";
import { fieldGuideAgent } from "./specialists/fieldGuide.js";
import { carouselStaticAgent } from "./specialists/carouselStatic.js";
import { softCtaAuthorityAgent } from "./specialists/softCtaAuthority.js";

const agents: SpecialistAgent[] = [
  mythBustAgent,
  metricCaseAgent,
  processLadderAgent,
  opinionHotTakeAgent,
  beforeAfterAgent,
  fieldGuideAgent,
  carouselStaticAgent,
  softCtaAuthorityAgent,
];

export const AGENT_DISPLAY_NAMES: Record<PostType, string> = {
  myth_bust_static: "MythBustSpecialist",
  metric_case_static: "MetricCaseSpecialist",
  process_ladder_static: "ProcessLadderSpecialist",
  opinion_hot_take_static: "OpinionHotTakeSpecialist",
  before_after_static: "BeforeAfterSpecialist",
  field_guide_static: "FieldGuideSpecialist",
  carousel_static: "CarouselStaticSpecialist",
  soft_cta_authority_static: "SoftCtaAuthoritySpecialist",
};

export const specialistRegistry: Record<PostType, SpecialistAgent> =
  Object.fromEntries(agents.map((a) => [a.postType, a])) as Record<
    PostType,
    SpecialistAgent
  >;

export function normalizePostType(id: string): PostType {
  const resolved = resolveEnginePostType(id);
  if (!resolved) {
    throw new Error(
      `No specialist registered for postType="${id}". Use engine IDs or data-contract IDs from data/post_types.json.`,
    );
  }
  return resolved;
}

export function getSpecialist(postType: string | PostType): SpecialistAgent {
  const resolved = normalizePostType(postType);
  const agent = specialistRegistry[resolved];
  if (!agent) {
    throw new Error(`No specialist registered for postType="${postType}"`);
  }
  return agent;
}

export function listPostTypes(): PostType[] {
  return agents.map((a) => a.postType);
}

export function describeRegistry(): Array<{
  postType: PostType;
  description: string;
  patternIds: string[];
  agent: string;
}> {
  return agents.map((a) => ({
    postType: a.postType,
    description: a.description,
    patternIds: a.patternIds,
    agent: AGENT_DISPLAY_NAMES[a.postType],
  }));
}
