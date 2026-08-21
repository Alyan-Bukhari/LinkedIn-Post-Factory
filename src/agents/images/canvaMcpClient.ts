/**
 * Canva MCP client for Node (stdio → mcp-remote → https://mcp.canva.com/mcp).
 *
 * Flow (verified against user-Canva tool schemas):
 *   generate-design → create-design-from-candidate → get-export-formats → export-design
 *
 * OAuth: mcp-remote stores tokens under ~/.mcp-auth/mcp-remote-<version>/.
 * First connect may open a browser; Cursor's user-Canva OAuth is separate but
 * often shares the same mcp-remote cache when URL matches.
 *
 * Working generate-design args (verified live 2026-08-11):
 *   { query: "<Cursor canvaPrompt>", design_type: "instagram_post", user_intent?: "..." }
 * Response shape:
 *   { job: { id, status, result: { generated_designs: [{ candidate_id, url, thumbnails }] } } }
 * Then create-design-from-candidate({ job_id: job.id, candidate_id }) → design_id (D…)
 * Then get-export-formats → export-design({ design_id, format: { type: "png", ... } })
 */

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import type { CanvaDesignType } from "./canvaImageAgent.js";

const CANVA_MCP_URL = "https://mcp.canva.com/mcp";

export interface CanvaGenerateDesignArgs {
  query: string;
  design_type: CanvaDesignType | string;
  user_intent?: string;
  brand_kit_id?: string;
  asset_ids?: string[];
}

export interface CanvaDesignCandidate {
  candidate_id: string;
  job_id?: string;
  url?: string;
  thumbnail_url?: string;
  preview_url?: string;
  [key: string]: unknown;
}

export interface CanvaGenerateDesignResult {
  job_id: string;
  candidates: CanvaDesignCandidate[];
  raw: unknown;
}

export interface CanvaCreateFromCandidateResult {
  design_id: string;
  edit_url?: string;
  view_url?: string;
  thumbnail_url?: string;
  raw: unknown;
}

export interface CanvaExportResult {
  design_id: string;
  urls: string[];
  raw: unknown;
}

export interface CanvaMcpDesignPipelineResult {
  ok: boolean;
  job_id?: string;
  candidate_id?: string;
  design_id?: string;
  design_url?: string;
  export_urls: string[];
  png_paths: string[];
  error?: string;
  notes: string[];
}

function asRecord(v: unknown): Record<string, unknown> | null {
  return v && typeof v === "object" ? (v as Record<string, unknown>) : null;
}

function collectStrings(value: unknown, into: string[] = []): string[] {
  if (typeof value === "string" && value.trim()) {
    into.push(value);
    return into;
  }
  if (Array.isArray(value)) {
    for (const item of value) collectStrings(item, into);
    return into;
  }
  const obj = asRecord(value);
  if (!obj) return into;
  for (const v of Object.values(obj)) collectStrings(v, into);
  return into;
}

/** Pull JSON / text payload out of an MCP CallToolResult. */
export function unwrapMcpToolResult(result: unknown): unknown {
  const r = asRecord(result);
  if (!r) return result;
  const content = r.content;
  if (!Array.isArray(content)) {
    if (r.structuredContent !== undefined) return r.structuredContent;
    return result;
  }

  const texts: string[] = [];
  for (const part of content) {
    const p = asRecord(part);
    if (!p) continue;
    if (p.type === "text" && typeof p.text === "string") texts.push(p.text);
    if (p.type === "resource" && p.resource) {
      const res = asRecord(p.resource);
      if (res && typeof res.text === "string") texts.push(res.text);
    }
  }

  if (r.structuredContent !== undefined) return r.structuredContent;

  const joined = texts.join("\n").trim();
  if (!joined) return result;
  try {
    return JSON.parse(joined);
  } catch {
    // Sometimes tools return JSON fenced in markdown
    const fence = joined.match(/```(?:json)?\s*([\s\S]*?)```/);
    if (fence?.[1]) {
      try {
        return JSON.parse(fence[1].trim());
      } catch {
        /* fall through */
      }
    }
    return { text: joined, raw: result };
  }
}

function findFirstString(
  obj: unknown,
  keys: string[],
): string | undefined {
  const rec = asRecord(obj);
  if (!rec) return undefined;
  for (const key of keys) {
    const v = rec[key];
    if (typeof v === "string" && v.trim()) return v.trim();
  }
  for (const v of Object.values(rec)) {
    if (v && typeof v === "object") {
      const nested = findFirstString(v, keys);
      if (nested) return nested;
    }
  }
  return undefined;
}

/** Observed Canva generate-design shape: `{ job: { id, result: { generated_designs: [...] } } }`. */
function extractJobId(payload: unknown): string {
  const root = asRecord(payload) ?? {};
  const job = asRecord(root.job);
  if (job && typeof job.id === "string" && job.id.trim()) return job.id.trim();
  return (
    findFirstString(payload, ["job_id", "jobId", "generation_job_id"]) ?? ""
  );
}

function extractCandidates(payload: unknown): CanvaDesignCandidate[] {
  const root = asRecord(payload) ?? {};
  const job = asRecord(root.job);
  const result = asRecord(job?.result) ?? asRecord(root.result);
  const pools: unknown[] = [
    result?.generated_designs,
    root.generated_designs,
    root.candidates,
    root.designs,
    root.design_candidates,
    root.results,
    asRecord(root.data)?.candidates,
    asRecord(root.data)?.designs,
  ].filter(Boolean);

  let list: unknown[] = [];
  for (const pool of pools) {
    if (Array.isArray(pool) && pool.length) {
      list = pool;
      break;
    }
  }

  // Flat single-candidate responses
  if (!list.length) {
    const singleId = findFirstString(payload, [
      "candidate_id",
      "candidateId",
    ]);
    if (singleId) list = [payload];
  }

  const jobId = extractJobId(payload);

  return list
    .map((item) => {
      const rec = asRecord(item) ?? {};
      const candidate_id =
        findFirstString(rec, ["candidate_id", "candidateId"]) ?? "";
      if (!candidate_id) return null;
      const thumbs = rec.thumbnails;
      const thumbUrl = Array.isArray(thumbs)
        ? findFirstString(thumbs[0], ["url"])
        : undefined;
      return {
        ...rec,
        candidate_id,
        job_id:
          findFirstString(rec, ["job_id", "jobId"]) ?? jobId ?? undefined,
        url: findFirstString(rec, ["url", "design_url", "preview_url"]),
        thumbnail_url:
          findFirstString(rec, [
            "thumbnail_url",
            "thumbnailUrl",
            "preview_url",
            "thumbnail",
          ]) ?? thumbUrl,
      } as CanvaDesignCandidate;
    })
    .filter((c): c is CanvaDesignCandidate => Boolean(c));
}

function extractExportUrls(payload: unknown): string[] {
  const urls = new Set<string>();
  const root = asRecord(payload) ?? {};

  const directPools = [
    root.urls,
    root.download_urls,
    root.downloadUrls,
    asRecord(root.format)?.urls,
    asRecord(root.data)?.urls,
  ];
  for (const pool of directPools) {
    if (Array.isArray(pool)) {
      for (const u of pool) {
        if (typeof u === "string" && /^https?:\/\//i.test(u)) urls.add(u);
      }
    }
  }

  for (const s of collectStrings(payload)) {
    if (/^https?:\/\//i.test(s) && /(canva|export|download)/i.test(s)) {
      urls.add(s);
    } else if (/^https?:\/\/[^\s"]+\.(png|jpg|jpeg)(\?|$)/i.test(s)) {
      urls.add(s);
    }
  }

  return [...urls];
}

export class CanvaMcpClient {
  private client: Client | null = null;
  private transport: StdioClientTransport | null = null;

  /** Connect via stdio to mcp-remote → Canva MCP. */
  async connect(opts?: {
    canvaMcpUrl?: string;
    /** Extra env for the mcp-remote child (never log secrets). */
    env?: Record<string, string | undefined>;
  }): Promise<void> {
    if (this.client) return;

    const url = opts?.canvaMcpUrl || process.env.CANVA_MCP_URL || CANVA_MCP_URL;
    const transport = new StdioClientTransport({
      command: "npx",
      args: ["-y", "mcp-remote@latest", url],
      env: {
        ...process.env,
        ...(opts?.env ?? {}),
      } as Record<string, string>,
      stderr: "pipe",
    });

    const client = new Client(
      { name: "linkedin-post-factory", version: "0.1.0" },
      { capabilities: {} },
    );

    await client.connect(transport);
    this.client = client;
    this.transport = transport;
  }

  async listTools(): Promise<string[]> {
    const client = this.requireClient();
    const listed = await client.listTools();
    return (listed.tools ?? []).map((t) => t.name);
  }

  async callTool(
    name: string,
    args: Record<string, unknown>,
  ): Promise<unknown> {
    const client = this.requireClient();
    const result = await client.callTool({ name, arguments: args });
    if (asRecord(result)?.isError) {
      const unwrapped = unwrapMcpToolResult(result);
      const msg =
        typeof unwrapped === "string"
          ? unwrapped
          : JSON.stringify(unwrapped).slice(0, 500);
      throw new Error(`Canva MCP tool ${name} error: ${msg}`);
    }
    return unwrapMcpToolResult(result);
  }

  async generateDesign(
    args: CanvaGenerateDesignArgs,
  ): Promise<CanvaGenerateDesignResult> {
    const payload = await this.callTool("generate-design", {
      query: args.query,
      design_type: args.design_type,
      ...(args.user_intent ? { user_intent: args.user_intent.slice(0, 255) } : {}),
      ...(args.brand_kit_id ? { brand_kit_id: args.brand_kit_id } : {}),
      ...(args.asset_ids?.length ? { asset_ids: args.asset_ids } : {}),
    });

    const candidates = extractCandidates(payload);
    const job_id = extractJobId(payload) || candidates[0]?.job_id || "";
    if (!job_id && !candidates.length) {
      throw new Error(
        `generate-design returned no job_id/candidates: ${JSON.stringify(payload).slice(0, 600)}`,
      );
    }
    return { job_id, candidates, raw: payload };
  }

  async createDesignFromCandidate(opts: {
    job_id: string;
    candidate_id: string;
    user_intent?: string;
  }): Promise<CanvaCreateFromCandidateResult> {
    const payload = await this.callTool("create-design-from-candidate", {
      job_id: opts.job_id,
      candidate_id: opts.candidate_id,
      user_intent:
        opts.user_intent?.slice(0, 255) ??
        "Commit preferred Canva candidate to an editable design",
    });

    const design_id =
      findFirstString(payload, ["design_id", "designId", "id"]) ?? "";
    if (!design_id || !/^D[a-zA-Z0-9_-]+$/.test(design_id)) {
      // Sometimes nested under design
      const nested = findFirstString(asRecord(payload)?.design, [
        "id",
        "design_id",
      ]);
      if (nested && /^D[a-zA-Z0-9_-]+$/.test(nested)) {
        return {
          design_id: nested,
          edit_url: findFirstString(payload, ["edit_url", "urls.edit_url"]),
          view_url: findFirstString(payload, ["view_url", "urls.view_url"]),
          thumbnail_url: findFirstString(payload, [
            "thumbnail_url",
            "thumbnail.url",
          ]),
          raw: payload,
        };
      }
      throw new Error(
        `create-design-from-candidate missing design_id: ${JSON.stringify(payload).slice(0, 600)}`,
      );
    }

    return {
      design_id,
      edit_url: findFirstString(payload, ["edit_url"]),
      view_url: findFirstString(payload, ["view_url"]),
      thumbnail_url: findFirstString(payload, ["thumbnail_url"]),
      raw: payload,
    };
  }

  async getExportFormats(design_id: string): Promise<unknown> {
    return this.callTool("get-export-formats", {
      design_id,
      user_intent: "Confirm PNG export is supported before export-design",
    });
  }

  async exportDesign(opts: {
    design_id: string;
    width?: number;
    height?: number;
    user_intent?: string;
  }): Promise<CanvaExportResult> {
    await this.getExportFormats(opts.design_id);

    const format: Record<string, unknown> = {
      type: "png",
      export_quality: "regular",
      lossless: true,
    };
    if (opts.width) format.width = opts.width;
    if (opts.height) format.height = opts.height;

    const payload = await this.callTool("export-design", {
      design_id: opts.design_id,
      format,
      user_intent:
        opts.user_intent?.slice(0, 255) ??
        "Export LinkedIn PNG for Post Factory",
    });

    return {
      design_id: opts.design_id,
      urls: extractExportUrls(payload),
      raw: payload,
    };
  }

  async downloadPngs(opts: {
    urls: string[];
    outputDir: string;
    /** File prefix, e.g. "01" → 01.png or 01-1.png for multi */
    filePrefix?: string;
  }): Promise<string[]> {
    await mkdir(opts.outputDir, { recursive: true });
    const paths: string[] = [];
    const prefix = opts.filePrefix ?? "canva";

    for (let i = 0; i < opts.urls.length; i++) {
      const url = opts.urls[i]!;
      const res = await fetch(url);
      if (!res.ok) {
        throw new Error(`Failed to download Canva export (${res.status}): ${url.slice(0, 120)}`);
      }
      const buf = Buffer.from(await res.arrayBuffer());
      const name =
        opts.urls.length === 1 ? `${prefix}.png` : `${prefix}-${i + 1}.png`;
      const abs = path.join(opts.outputDir, name);
      await writeFile(abs, buf);
      paths.push(abs);
    }
    return paths;
  }

  /**
   * Full pipeline: generate → pick first candidate → create → export PNG → download.
   */
  async generateDesignAndExportPng(opts: {
    query: string;
    design_type: CanvaDesignType | string;
    user_intent?: string;
    outputDir: string;
    filePrefix?: string;
    width?: number;
    height?: number;
    candidateIndex?: number;
  }): Promise<CanvaMcpDesignPipelineResult> {
    const notes: string[] = [];
    try {
      if (!this.client) await this.connect();

      const generated = await this.generateDesign({
        query: opts.query,
        design_type: opts.design_type,
        user_intent: opts.user_intent,
      });
      notes.push(`generate-design job_id=${generated.job_id}`);

      if (!generated.candidates.length) {
        return {
          ok: false,
          job_id: generated.job_id,
          export_urls: [],
          png_paths: [],
          error: "No design candidates returned",
          notes,
        };
      }

      const idx = Math.min(
        Math.max(0, opts.candidateIndex ?? 0),
        generated.candidates.length - 1,
      );
      const candidate = generated.candidates[idx]!;
      const job_id = generated.job_id || candidate.job_id || "";
      notes.push(
        `selected candidate_id=${candidate.candidate_id} (${idx + 1}/${generated.candidates.length})`,
      );

      const created = await this.createDesignFromCandidate({
        job_id,
        candidate_id: candidate.candidate_id,
        user_intent: opts.user_intent,
      });
      notes.push(`design_id=${created.design_id}`);

      const exported = await this.exportDesign({
        design_id: created.design_id,
        width: opts.width,
        height: opts.height,
        user_intent: opts.user_intent,
      });
      notes.push(`export urls=${exported.urls.length}`);

      if (!exported.urls.length) {
        return {
          ok: false,
          job_id,
          candidate_id: candidate.candidate_id,
          design_id: created.design_id,
          design_url: created.edit_url ?? created.view_url,
          export_urls: [],
          png_paths: [],
          error: "export-design returned no download URLs",
          notes,
        };
      }

      const png_paths = await this.downloadPngs({
        urls: exported.urls,
        outputDir: opts.outputDir,
        filePrefix: opts.filePrefix ?? "01",
      });
      notes.push(`downloaded ${png_paths.length} PNG(s)`);

      return {
        ok: true,
        job_id,
        candidate_id: candidate.candidate_id,
        design_id: created.design_id,
        design_url: created.edit_url ?? created.view_url,
        export_urls: exported.urls,
        png_paths,
        notes,
      };
    } catch (err) {
      return {
        ok: false,
        export_urls: [],
        png_paths: [],
        error: err instanceof Error ? err.message : String(err),
        notes,
      };
    }
  }

  async close(): Promise<void> {
    try {
      await this.client?.close();
    } catch {
      /* ignore */
    }
    try {
      await this.transport?.close();
    } catch {
      /* ignore */
    }
    this.client = null;
    this.transport = null;
  }

  private requireClient(): Client {
    if (!this.client) {
      throw new Error("CanvaMcpClient not connected — call connect() first");
    }
    return this.client;
  }
}

/** Convenience one-shot used by orchestrator / scripts. */
export async function runCanvaMcpDesignJob(opts: {
  query: string;
  design_type: CanvaDesignType | string;
  outputDir: string;
  user_intent?: string;
  filePrefix?: string;
  width?: number;
  height?: number;
}): Promise<CanvaMcpDesignPipelineResult> {
  const client = new CanvaMcpClient();
  try {
    await client.connect();
    return await client.generateDesignAndExportPng(opts);
  } finally {
    await client.close();
  }
}
