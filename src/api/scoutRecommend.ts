/**
 * Scout recommend — pick 3 post angles from local scouting pack.
 * Patterns + peer posts under ../scouting/ (never copy peer captions).
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "../..");
const SCOUTING_ROOT = path.resolve(ROOT, "..", "scouting");

export type ScoutPostType =
  | "myth_bust_static"
  | "metric_case_static"
  | "process_ladder_static"
  | "opinion_hot_take_static"
  | "before_after_static"
  | "field_guide_static"
  | "carousel_static"
  | "soft_cta_authority_static";

export interface ScoutAngle {
  id: string;
  topic: string;
  whyTrending: string;
  patternId: string;
  patternName: string;
  postType: ScoutPostType;
  postTypeLabel: string;
  peerSignal?: string;
}

export interface ScoutRecommendResult {
  ok: true;
  angles: ScoutAngle[];
  source: string;
  refreshed: boolean;
  scoutingPath: string;
  peerPostsConsidered: number;
}

interface PatternRow {
  pattern_id: string;
  pattern_name: string;
  beta_works_angle?: string;
  best_for?: string;
  structure?: string;
  example_companies?: string[];
  static_linkedin_suitable?: boolean;
}

interface PostTypeRow {
  id: string;
  label: string;
  mapped_pattern_ids?: string[];
  description?: string;
}

interface PeerPost {
  company_name: string;
  platform: string;
  headline_hook: string;
  topics_themes: string;
  why_it_works: string;
  likes: number;
  comments: number;
  post_date: string;
}

const ENGINE_IDS: Record<string, ScoutPostType> = {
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

function readJson<T>(filePath: string): T {
  return JSON.parse(readFileSync(filePath, "utf8")) as T;
}

/** Minimal CSV parser (handles quoted fields). */
function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
      continue;
    }
    if (ch === ",") {
      row.push(cell);
      cell = "";
      continue;
    }
    if (ch === "\n" || (ch === "\r" && next === "\n")) {
      if (ch === "\r") i++;
      row.push(cell);
      cell = "";
      if (row.some((c) => c.trim())) rows.push(row);
      row = [];
      continue;
    }
    if (ch === "\r") {
      row.push(cell);
      cell = "";
      if (row.some((c) => c.trim())) rows.push(row);
      row = [];
      continue;
    }
    cell += ch;
  }
  if (cell.length || row.length) {
    row.push(cell);
    if (row.some((c) => c.trim())) rows.push(row);
  }
  if (!rows.length) return [];
  const headers = rows[0].map((h) => h.trim());
  return rows.slice(1).map((cols) => {
    const obj: Record<string, string> = {};
    headers.forEach((h, idx) => {
      obj[h] = (cols[idx] ?? "").trim();
    });
    return obj;
  });
}

function loadPeerPosts(): PeerPost[] {
  const csvPath = path.join(SCOUTING_ROOT, "03_post_scouting.csv");
  if (!existsSync(csvPath)) return [];
  const rows = parseCsv(readFileSync(csvPath, "utf8"));
  return rows
    .filter((r) => /linkedin/i.test(r.platform || ""))
    .map((r) => ({
      company_name: r.company_name || "Peer",
      platform: r.platform || "LinkedIn",
      headline_hook: r.headline_hook || "",
      topics_themes: r.topics_themes || "",
      why_it_works: r.why_it_works || "",
      likes: Number(r.likes) || 0,
      comments: Number(r.comments) || 0,
      post_date: r.post_date || "",
    }));
}

function tokenize(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter((w) => w.length > 3),
  );
}

function overlapScore(a: Set<string>, b: Set<string>): number {
  let n = 0;
  for (const t of a) if (b.has(t)) n++;
  return n;
}

function isMetaAngle(text: string): boolean {
  return /sibling pattern|adapt in beta works voice|recreate tips/i.test(text);
}

function topicFromPattern(
  pattern: PatternRow,
  peer: PeerPost | undefined,
): string {
  const angle = (pattern.beta_works_angle || "").trim();
  if (angle && !isMetaAngle(angle)) {
    // Turn angle notes into a concrete topic seed (not a peer caption paste).
    const first = angle.split(/[.;]/)[0]?.trim() || angle;
    if (first.length >= 12 && first.length <= 140) return first;
    return first.slice(0, 140);
  }

  const best = (pattern.best_for || "").trim();
  if (best && !isMetaAngle(best)) {
    return `${best} — Beta Works take`;
  }

  if (peer?.topics_themes) {
    const theme = peer.topics_themes.split(/[;,]/)[0]?.trim();
    if (theme) {
      return `${theme} — Beta Works angle for founders`;
    }
  }

  // Strip parenthetical meta from sibling-style angles if that's all we have.
  if (angle) {
    const paren = angle.match(/\(([^)]+)\)/);
    if (paren?.[1]) return `${paren[1].trim()} — Beta Works take`;
  }

  return pattern.pattern_name;
}

function whyTrending(
  pattern: PatternRow,
  peer: PeerPost | undefined,
  peersHit: number,
): string {
  const bits: string[] = [];
  if (peer?.why_it_works) {
    bits.push(peer.why_it_works.replace(/\s+/g, " ").slice(0, 160));
  } else if (pattern.best_for) {
    bits.push(`Peers lean on “${pattern.best_for}” structures.`);
  }
  if (peer?.company_name) {
    bits.push(
      `${peer.company_name} and similar studios are posting in this lane.`,
    );
  } else if (peersHit > 0) {
    bits.push(`${peersHit} scouted LinkedIn posts echo this pattern.`);
  }
  if (pattern.example_companies?.length) {
    bits.push(`Seen across ${pattern.example_companies.slice(0, 3).join(", ")}.`);
  }
  return bits.join(" ").trim() || "Strong static-LinkedIn fit from scouting pack.";
}

/**
 * Optional light refresh: HEAD/GET top peer sites from competitor seed.
 * Failures are ignored — recommendations still come from local pack.
 */
async function lightPeerRefresh(): Promise<{
  checked: number;
  ok: number;
  notes: string[];
}> {
  const seedPath = path.join(SCOUTING_ROOT, "01_competitor_seed.json");
  if (!existsSync(seedPath)) {
    return { checked: 0, ok: 0, notes: ["No competitor seed for refresh."] };
  }
  const seed = readJson<{
    competitors?: Array<{ name?: string; website?: string; tier?: string }>;
  }>(seedPath);
  const peers = (seed.competitors ?? [])
    .filter((c) => c.website && (c.tier === "A" || c.tier === "B"))
    .slice(0, 5);

  const notes: string[] = [];
  let ok = 0;
  await Promise.all(
    peers.map(async (peer) => {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 3500);
        const res = await fetch(peer.website!, {
          method: "HEAD",
          redirect: "follow",
          signal: controller.signal,
        });
        clearTimeout(timer);
        if (res.ok || res.status < 500) {
          ok++;
          notes.push(`${peer.name}: reachable`);
        } else {
          notes.push(`${peer.name}: HTTP ${res.status}`);
        }
      } catch {
        notes.push(`${peer.name}: unreachable (using cached scouting)`);
      }
    }),
  );
  return { checked: peers.length, ok, notes };
}

export async function recommendScoutAngles(opts?: {
  refresh?: boolean;
  count?: number;
}): Promise<ScoutRecommendResult> {
  const count = Math.min(Math.max(opts?.count ?? 3, 1), 5);
  const patternsPath = path.join(ROOT, "data", "patterns.json");
  const postTypesPath = path.join(ROOT, "data", "post_types.json");

  const patternsFile = readJson<{ patterns: PatternRow[] }>(patternsPath);
  const postTypesFile = readJson<{ post_types: PostTypeRow[] }>(postTypesPath);
  const patterns = patternsFile.patterns.filter(
    (p) => p.static_linkedin_suitable !== false,
  );
  const postTypes = postTypesFile.post_types;

  const patternToPostType = new Map<
    string,
    { postType: ScoutPostType; label: string }
  >();
  for (const pt of postTypes) {
    const engineId = ENGINE_IDS[pt.id];
    if (!engineId) continue;
    for (const pid of pt.mapped_pattern_ids ?? []) {
      if (!patternToPostType.has(pid)) {
        patternToPostType.set(pid, { postType: engineId, label: pt.label });
      }
    }
  }

  const peers = loadPeerPosts();
  let refreshed = false;
  let refreshNote = "";
  if (opts?.refresh) {
    const refresh = await lightPeerRefresh();
    refreshed = true;
    refreshNote = ` Light peer check: ${refresh.ok}/${refresh.checked} reachable.`;
  }

  type Scored = {
    pattern: PatternRow;
    postType: ScoutPostType;
    label: string;
    score: number;
    peer?: PeerPost;
    peersHit: number;
  };

  const scored: Scored[] = [];

  for (const pattern of patterns) {
    const mapped = patternToPostType.get(pattern.pattern_id);
    if (!mapped) continue;

    const patternTokens = tokenize(
      [
        pattern.pattern_name,
        pattern.beta_works_angle,
        pattern.best_for,
        pattern.structure,
        ...(pattern.example_companies ?? []),
      ]
        .filter(Boolean)
        .join(" "),
    );

    let bestPeer: PeerPost | undefined;
    let bestPeerScore = 0;
    let peersHit = 0;

    for (const peer of peers) {
      const peerTokens = tokenize(
        `${peer.headline_hook} ${peer.topics_themes} ${peer.why_it_works}`,
      );
      let s = overlapScore(patternTokens, peerTokens);
      if (
        pattern.example_companies?.some(
          (c) => c.toLowerCase() === peer.company_name.toLowerCase(),
        )
      ) {
        s += 4;
      }
      s += Math.min(3, Math.floor(peer.likes / 20) + Math.floor(peer.comments / 5));
      if (s > 0) peersHit++;
      if (s > bestPeerScore) {
        bestPeerScore = s;
        bestPeer = peer;
      }
    }

    const angle = (pattern.beta_works_angle || "").trim();
    const angleBonus = angle
      ? isMetaAngle(angle)
        ? 0
        : 4
      : 0;

    const base =
      2 +
      bestPeerScore +
      angleBonus +
      // mild daily rotation so recommendations aren't identical forever
      (createHash("sha1")
        .update(`${pattern.pattern_id}:${new Date().toISOString().slice(0, 10)}`)
        .digest()[0] %
        5);

    scored.push({
      pattern,
      postType: mapped.postType,
      label: mapped.label,
      score: base,
      peer: bestPeer,
      peersHit,
    });
  }

  scored.sort((a, b) => b.score - a.score);

  const picked: Scored[] = [];
  const usedPostTypes = new Set<string>();
  const usedPatterns = new Set<string>();

  for (const row of scored) {
    if (picked.length >= count) break;
    if (usedPatterns.has(row.pattern.pattern_id)) continue;
    if (usedPostTypes.has(row.postType) && picked.length < count) {
      // Prefer diversity of post types for the 3 cards
      if (usedPostTypes.size < count) continue;
    }
    picked.push(row);
    usedPostTypes.add(row.postType);
    usedPatterns.add(row.pattern.pattern_id);
  }

  // Fill if diversity filter left gaps
  for (const row of scored) {
    if (picked.length >= count) break;
    if (usedPatterns.has(row.pattern.pattern_id)) continue;
    picked.push(row);
    usedPatterns.add(row.pattern.pattern_id);
  }

  const angles: ScoutAngle[] = picked.slice(0, count).map((row, idx) => {
    const topic = topicFromPattern(row.pattern, row.peer);
    const why = whyTrending(row.pattern, row.peer, row.peersHit) + refreshNote;
    return {
      id: `${row.pattern.pattern_id}-${idx + 1}`,
      topic,
      whyTrending: why.trim(),
      patternId: row.pattern.pattern_id,
      patternName: row.pattern.pattern_name,
      postType: row.postType,
      postTypeLabel: row.label.replace(/\s+Static$/i, "").trim(),
      peerSignal: row.peer
        ? `${row.peer.company_name}${row.peer.post_date ? ` · ${row.peer.post_date}` : ""}`
        : undefined,
    };
  });

  return {
    ok: true,
    angles,
    source: "scouting/03_post_scouting.csv + data/patterns.json",
    refreshed,
    scoutingPath: SCOUTING_ROOT,
    peerPostsConsidered: peers.length,
  };
}
