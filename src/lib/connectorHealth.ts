/**
 * Non-secret connector health for /api/health(+ /full) and the UI status pill.
 * Never returns secret values — only SET/EMPTY and status summaries.
 */
import fs from "node:fs";
import path from "node:path";
import {
  getPublishReadiness,
  hasCursorAuth,
  PROJECT_ROOT,
  type EnvPresence,
} from "../config.js";

export type ConnectorLevel = "OK" | "DEGRADED" | "FAIL";

export interface ConnectorStatus {
  id: string;
  label: string;
  status: ConnectorLevel;
  /** One-line human summary (no secrets). */
  summary: string;
  /** One-line fix when not OK. */
  fix?: string;
}

export interface ScoutDataStats {
  factoryPosts: number;
  factoryPatterns: number;
  factoryStaticPatterns: number;
  factoryPostTypes: number;
  scoutingRootPresent: boolean;
  scoutingPostRows: number | null;
  scoutingPatternsXlsxBytes: number | null;
}

export interface FullHealthReport {
  ok: boolean;
  /** One-click publish path (Cursor + Ayrshare + scout + API). */
  overall: ConnectorLevel;
  /** Worst across all connectors including optional CMA / Taplio / Canva. */
  overallAll?: ConnectorLevel;
  /** Short UI pill copy, e.g. "All systems ready" / "Fix Ayrshare". */
  pill: string;
  checkedAt: string;
  engineMode?: string;
  connectors: ConnectorStatus[];
  publish: {
    canLiveAyrshare: boolean;
    canLiveLocalLinkedIn: boolean;
    linkedInTokenKind: "oauth" | "wpl_cookie" | "empty" | "unknown";
    blockers: string[];
  };
  env: Record<string, EnvPresence | string>;
  scout: ScoutDataStats;
  metaReadiness: {
    status: ConnectorLevel;
    summary: string;
    next: string[];
  };
}

function presence(key: string): EnvPresence {
  return process.env[key]?.trim() ? "SET" : "EMPTY";
}

function parseBool(value: string | undefined, fallback = false): boolean {
  if (value === undefined) return fallback;
  return ["1", "true", "yes", "on"].includes(value.toLowerCase());
}

/** WPL_AP1.* values are browser session cookies, not Developer Portal OAuth tokens. */
export function classifyLinkedInToken(
  token: string | undefined,
): "oauth" | "wpl_cookie" | "empty" | "unknown" {
  const t = token?.trim() || "";
  if (!t) return "empty";
  if (/^WPL_/i.test(t) || t.length < 50) return "wpl_cookie";
  if (t.length >= 80) return "oauth";
  return "unknown";
}

function countJsonList(filePath: string, keys: string[]): number {
  try {
    const raw = JSON.parse(fs.readFileSync(filePath, "utf8")) as unknown;
    if (Array.isArray(raw)) return raw.length;
    if (raw && typeof raw === "object") {
      const obj = raw as Record<string, unknown>;
      for (const k of keys) {
        const v = obj[k];
        if (Array.isArray(v)) return v.length;
        if (typeof v === "number" && Number.isFinite(v)) return v;
      }
    }
  } catch {
    // ignore
  }
  return 0;
}

export function getScoutDataStats(): ScoutDataStats {
  const dataDir = path.join(PROJECT_ROOT, "data");
  const scoutingRoot = path.resolve(PROJECT_ROOT, "..", "scouting");
  const postsFile = path.join(dataDir, "example_posts.json");
  const patternsFile = path.join(dataDir, "patterns.json");
  const typesFile = path.join(dataDir, "post_types.json");

  let factoryStaticPatterns = 0;
  try {
    const patterns = JSON.parse(fs.readFileSync(patternsFile, "utf8")) as {
      static_suitable_count?: number;
    };
    factoryStaticPatterns = Number(patterns.static_suitable_count) || 0;
  } catch {
    factoryStaticPatterns = 0;
  }

  let scoutingPostRows: number | null = null;
  let scoutingPatternsXlsxBytes: number | null = null;
  const scoutingRootPresent = fs.existsSync(scoutingRoot);
  if (scoutingRootPresent) {
    const csv = path.join(scoutingRoot, "03_post_scouting.csv");
    const xlsx = path.join(scoutingRoot, "04_content_patterns.xlsx");
    try {
      if (fs.existsSync(csv)) {
        const lines = fs.readFileSync(csv, "utf8").split(/\r?\n/).filter(Boolean);
        scoutingPostRows = Math.max(0, lines.length - 1);
      }
    } catch {
      scoutingPostRows = null;
    }
    try {
      if (fs.existsSync(xlsx)) {
        scoutingPatternsXlsxBytes = fs.statSync(xlsx).size;
      }
    } catch {
      scoutingPatternsXlsxBytes = null;
    }
  }

  return {
    factoryPosts: countJsonList(postsFile, ["count", "posts", "example_posts"]),
    factoryPatterns: countJsonList(patternsFile, ["count", "patterns"]),
    factoryStaticPatterns,
    factoryPostTypes: countJsonList(typesFile, [
      "post_types",
      "postTypes",
      "types",
    ]),
    scoutingRootPresent,
    scoutingPostRows,
    scoutingPatternsXlsxBytes,
  };
}

function worst(...levels: ConnectorLevel[]): ConnectorLevel {
  if (levels.includes("FAIL")) return "FAIL";
  if (levels.includes("DEGRADED")) return "DEGRADED";
  return "OK";
}

function pickPill(connectors: ConnectorStatus[]): string {
  const criticalIds = new Set([
    "local_api",
    "cursor_llm",
    "ayrshare",
    "scouting",
  ]);
  const fail = connectors.find(
    (c) => criticalIds.has(c.id) && c.status === "FAIL",
  );
  if (fail) {
    if (fail.id === "ayrshare") return "Fix Ayrshare";
    if (fail.id === "cursor_llm") return "Fix Cursor";
    if (fail.id === "scouting") return "Fix scouting data";
    if (fail.id === "local_api") return "Fix local API";
    return `Fix ${fail.label}`;
  }
  const deg = connectors.find(
    (c) => criticalIds.has(c.id) && c.status === "DEGRADED",
  );
  if (deg) {
    if (deg.id === "ayrshare") return "Fix Ayrshare";
    if (deg.id === "cursor_llm") return "Fix Cursor";
    return `${deg.label} needs attention`;
  }
  return "All systems ready";
}

export interface AyrshareProbeResult {
  ok: boolean;
  statusCode?: number;
  linkedInConnected: boolean;
  linkedInIsPage: boolean;
  linkedInDisplayName?: string;
  monthlyPostCount?: number;
  monthlyPostQuota?: number;
  error?: string;
}

/** Live probe of Ayrshare /api/user (never returns the API key). */
export async function probeAyrshareUser(
  timeoutMs = 8000,
): Promise<AyrshareProbeResult> {
  const apiKey = process.env.AYRSHARE_API_KEY?.trim();
  if (!apiKey) {
    return {
      ok: false,
      linkedInConnected: false,
      linkedInIsPage: false,
      error: "AYRSHARE_API_KEY empty",
    };
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch("https://api.ayrshare.com/api/user", {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: ctrl.signal,
    });
    const body = (await res.json().catch(() => ({}))) as {
      activeSocialAccounts?: string[];
      displayNames?: Array<{
        platform?: string;
        type?: string;
        displayName?: string;
        profileUrl?: string;
      }>;
      monthlyPostCount?: number;
      monthlyPostQuota?: number;
      error?: string;
      message?: string;
      code?: number;
    };
    if (!res.ok) {
      return {
        ok: false,
        statusCode: res.status,
        linkedInConnected: false,
        linkedInIsPage: false,
        error: body.error || body.message || `HTTP ${res.status}`,
      };
    }
    const accounts = body.activeSocialAccounts ?? [];
    const linkedInConnected = accounts.includes("linkedin");
    const li = (body.displayNames ?? []).find((d) => d.platform === "linkedin");
    const linkedInIsPage =
      li?.type === "corporate" ||
      Boolean(li?.profileUrl?.includes("/company/"));
    return {
      ok: true,
      statusCode: res.status,
      linkedInConnected,
      linkedInIsPage,
      linkedInDisplayName: li?.displayName,
      monthlyPostCount: body.monthlyPostCount,
      monthlyPostQuota: body.monthlyPostQuota,
    };
  } catch (err) {
    return {
      ok: false,
      linkedInConnected: false,
      linkedInIsPage: false,
      error: err instanceof Error ? err.message : "Ayrshare probe failed",
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Build connector health. When `probeLive` is true, hits Ayrshare /api/user.
 * Cursor/Canva/Taplio MCP live calls stay out of Express (agent/chat side).
 */
export async function buildFullHealth(opts?: {
  engineMode?: string;
  probeLive?: boolean;
  /** Optional agent-side notes merged into connector summaries. */
  agentNotes?: Partial<
    Record<
      "canva_mcp" | "taplio_mcp" | "microsoft_learn_mcp" | "cursor_llm",
      { status: ConnectorLevel; summary: string; fix?: string }
    >
  >;
}): Promise<FullHealthReport> {
  const readiness = getPublishReadiness();
  const tokenKind = classifyLinkedInToken(process.env.LINKEDIN_ACCESS_TOKEN);
  const scout = getScoutDataStats();
  const cursorSet = hasCursorAuth() || presence("CURSOR_API_KEY") === "SET";
  const ayrKey = presence("AYRSHARE_API_KEY");
  const ayrDry =
    parseBool(process.env.AYRSHARE_DRY_RUN, false) ||
    parseBool(process.env.DRY_RUN, false);

  let ayrProbe: AyrshareProbeResult | null = null;
  if (opts?.probeLive && ayrKey === "SET" && !ayrDry) {
    ayrProbe = await probeAyrshareUser();
  }

  const connectors: ConnectorStatus[] = [];

  connectors.push({
    id: "local_api",
    label: "Local API",
    status: "OK",
    summary: `Express health responding (engineMode=${opts?.engineMode ?? "unknown"})`,
  });

  const cursorNote = opts?.agentNotes?.cursor_llm;
  if (cursorNote) {
    connectors.push({
      id: "cursor_llm",
      label: "Cursor LLM",
      status: cursorNote.status,
      summary: cursorNote.summary,
      fix: cursorNote.fix,
    });
  } else if (!cursorSet) {
    connectors.push({
      id: "cursor_llm",
      label: "Cursor LLM",
      status: "FAIL",
      summary: "CURSOR_API_KEY empty and no ~/.cursor/sdk/auth.json",
      fix: "Set CURSOR_API_KEY from https://cursor.com/dashboard/api and restart npm run dev",
    });
  } else {
    connectors.push({
      id: "cursor_llm",
      label: "Cursor LLM",
      status: "OK",
      summary: "CURSOR_API_KEY SET (Agent.prompt smoke not run in this request)",
    });
  }

  const canvaNote = opts?.agentNotes?.canva_mcp;
  if (canvaNote) {
    connectors.push({
      id: "canva_mcp",
      label: "Canva MCP",
      status: canvaNote.status,
      summary: canvaNote.summary,
      fix: canvaNote.fix,
    });
  } else {
    const imageProvider = process.env.IMAGE_PROVIDER?.trim() || "canva";
    connectors.push({
      id: "canva_mcp",
      label: "Canva MCP",
      status: "OK",
      summary:
        imageProvider === "canva"
          ? "IMAGE_PROVIDER=canva; MCP live status verified in Agent chat (not from Express)"
          : `IMAGE_PROVIDER=${imageProvider}; Canva MCP optional`,
      fix: "If generate-design fails, check user-Canva auth/quota in Cursor",
    });
  }

  if (ayrKey === "EMPTY") {
    connectors.push({
      id: "ayrshare",
      label: "Ayrshare",
      status: "FAIL",
      summary: "AYRSHARE_API_KEY empty — Page publish mocked",
      fix: "Paste Primary API key into .env as AYRSHARE_API_KEY, AYRSHARE_DRY_RUN=0, restart",
    });
  } else if (ayrDry) {
    connectors.push({
      id: "ayrshare",
      label: "Ayrshare",
      status: "DEGRADED",
      summary: "Key SET but dry-run is on — posts are mocked",
      fix: "Set AYRSHARE_DRY_RUN=0 and DRY_RUN=0, restart npm run dev",
    });
  } else if (ayrProbe) {
    if (!ayrProbe.ok) {
      connectors.push({
        id: "ayrshare",
        label: "Ayrshare",
        status: "FAIL",
        summary: `Key SET but /api/user failed: ${ayrProbe.error ?? "unknown"}`,
        fix: "Regenerate Primary API key at app.ayrshare.com and update .env",
      });
    } else if (!ayrProbe.linkedInConnected) {
      connectors.push({
        id: "ayrshare",
        label: "Ayrshare",
        status: "FAIL",
        summary: "/api/user OK but LinkedIn not connected",
        fix: "In Ayrshare Social Accounts, link the LinkedIn Company Page",
      });
    } else if (!ayrProbe.linkedInIsPage) {
      connectors.push({
        id: "ayrshare",
        label: "Ayrshare",
        status: "DEGRADED",
        summary:
          "LinkedIn connected but not as corporate Page — may post to personal profile",
        fix: "Re-link LinkedIn as the Beta Works Company Page (type=corporate)",
      });
    } else {
      const quota =
        ayrProbe.monthlyPostQuota != null
          ? ` (${ayrProbe.monthlyPostCount ?? 0}/${ayrProbe.monthlyPostQuota} posts)`
          : "";
      connectors.push({
        id: "ayrshare",
        label: "Ayrshare",
        status: "OK",
        summary: `LinkedIn Page connected${ayrProbe.linkedInDisplayName ? ` (${ayrProbe.linkedInDisplayName})` : ""}${quota}`,
      });
    }
  } else {
    connectors.push({
      id: "ayrshare",
      label: "Ayrshare",
      status: readiness.canLiveAyrshare ? "OK" : "DEGRADED",
      summary: readiness.canLiveAyrshare
        ? "AYRSHARE_API_KEY SET, dry-run off (live /api/user not probed)"
        : "Ayrshare not ready for live publish",
      fix: readiness.canLiveAyrshare
        ? undefined
        : "Set AYRSHARE_API_KEY and AYRSHARE_DRY_RUN=0",
    });
  }

  if (tokenKind === "empty") {
    connectors.push({
      id: "linkedin_token",
      label: "LinkedIn token",
      status: "DEGRADED",
      summary:
        "No local OAuth token — Page publish uses Ayrshare (CMA not required for that path)",
      fix: "Optional: after CMA approval, paste Developer Portal token with w_organization_social",
    });
  } else if (tokenKind === "wpl_cookie") {
    connectors.push({
      id: "linkedin_token",
      label: "LinkedIn token",
      status: "FAIL",
      summary:
        "LINKEDIN_ACCESS_TOKEN is a WPL_* browser cookie — LinkedIn API returns INVALID_ACCESS_TOKEN; canLiveLocalLinkedIn env flag is misleading until cleared",
      fix: "Remove WPL cookie; use Ayrshare for Page posts, or get CMA OAuth token from Developer Portal",
    });
  } else {
    connectors.push({
      id: "linkedin_token",
      label: "LinkedIn token",
      status: readiness.canLiveLocalLinkedIn ? "OK" : "DEGRADED",
      summary: readiness.canLiveLocalLinkedIn
        ? "Token + org URN set, LINKEDIN_DRY_RUN=0 (CMA still required for live org posts)"
        : "Token present but local live publish not ready",
      fix: "Confirm CMA Approved + w_organization_social on the token",
    });
  }

  const taplioNote = opts?.agentNotes?.taplio_mcp;
  if (taplioNote) {
    connectors.push({
      id: "taplio_mcp",
      label: "Taplio MCP",
      status: taplioNote.status,
      summary: taplioNote.summary,
      fix: taplioNote.fix,
    });
  } else {
    const taplioEnv = parseBool(process.env.TAPLIO_MCP, false);
    connectors.push({
      id: "taplio_mcp",
      label: "Taplio MCP",
      status: taplioEnv ? "DEGRADED" : "DEGRADED",
      summary: taplioEnv
        ? "TAPLIO_MCP=1 but OAuth/MCP status unknown to Express"
        : "TAPLIO_MCP=0 — not on publish path (optional)",
      fix: "Authenticate user-taplio in Cursor if you want Taplio publish",
    });
  }

  const msNote = opts?.agentNotes?.microsoft_learn_mcp;
  connectors.push(
    msNote
      ? {
          id: "microsoft_learn_mcp",
          label: "Microsoft Learn MCP",
          status: msNote.status,
          summary: msNote.summary,
          fix: msNote.fix,
        }
      : {
          id: "microsoft_learn_mcp",
          label: "Microsoft Learn MCP",
          status: "OK",
          summary: "Optional docs MCP — not required for publish",
        },
  );

  const scoutOk =
    scout.factoryPosts > 0 &&
    scout.factoryPatterns > 0 &&
    scout.scoutingRootPresent;
  connectors.push({
    id: "scouting",
    label: "Scouting data",
    status: scoutOk ? "OK" : "FAIL",
    summary: scoutOk
      ? `Factory posts=${scout.factoryPosts}, patterns=${scout.factoryPatterns} (${scout.factoryStaticPatterns} static); scouting CSV rows=${scout.scoutingPostRows ?? "?"}`
      : "Missing factory data/ and/or ../scouting/",
    fix: scoutOk
      ? undefined
      : "Restore linkedin-post-factory/data/*.json and ../scouting/ artifacts",
  });

  const overallAll = worst(...connectors.map((c) => c.status));
  // One-click path cares about Ayrshare + Cursor + local API + scout
  // (local LinkedIn CMA / Taplio / Canva quota are secondary for the pill).
  const publishCritical = connectors.filter((c) =>
    ["local_api", "cursor_llm", "ayrshare", "scouting"].includes(c.id),
  );
  const publishOverall = worst(...publishCritical.map((c) => c.status));

  return {
    ok: publishOverall !== "FAIL",
    /** Status for the one-click LinkedIn publish path (drives UI pill color). */
    overall: publishOverall,
    /** Worst status across every connector (includes optional CMA / Taplio). */
    overallAll,
    pill: pickPill(connectors),
    checkedAt: new Date().toISOString(),
    engineMode: opts?.engineMode,
    connectors,
    publish: {
      canLiveAyrshare: readiness.canLiveAyrshare,
      // Honest: WPL cookie must not count as live-local-ready
      canLiveLocalLinkedIn:
        readiness.canLiveLocalLinkedIn && tokenKind === "oauth",
      linkedInTokenKind: tokenKind,
      blockers: [
        ...readiness.blockers,
        ...(tokenKind === "wpl_cookie"
          ? [
              "LINKEDIN_ACCESS_TOKEN is WPL cookie (invalid for LinkedIn API) — use Ayrshare or CMA OAuth",
            ]
          : []),
      ],
    },
    env: readiness.env,
    scout,
    metaReadiness: {
      status: "DEGRADED",
      summary:
        "Meta (Facebook/Instagram) not implemented — LinkedIn path is live via Ayrshare",
      next: [
        "Meta developer app + Facebook Page linked to an Instagram Business/Creator account",
        "Long-lived Page access token (or system user) with pages_manage_posts / pages_read_engagement",
        "instagram_content_publish (and related) for IG; Graph API version pinned",
        "Optional: connect Facebook + Instagram in Ayrshare for the same one-click publish shape",
        "Do not implement Meta posting until LinkedIn one-click UI is stable",
      ],
    },
  };
}
