import { deflateSync } from "node:zlib";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { getConfig, type AppConfig } from "../../config.js";
import type { BrandBrief } from "../../types.js";
import {
  openaiApiSize,
  type AspectMode,
  type ImageDimensions,
} from "./dimensions.js";

export interface RenderImageRequest {
  prompt: string;
  dimensions: ImageDimensions;
  aspectMode: AspectMode;
  label: string;
  /** Cool-blue support line from caption (preferred over prompt regex). */
  supportLine?: string;
  brief: BrandBrief;
  dryRun: boolean;
  cfg?: AppConfig;
}

export interface RenderImageResult {
  buffer: Buffer;
  provider: "openai" | "mock" | "canva";
  model?: string;
  apiSize?: string;
}

async function loadSharp(): Promise<typeof import("sharp") | null> {
  try {
    return await import("sharp");
  } catch {
    return null;
  }
}

function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace("#", "");
  const full = h.length === 3 ? h.split("").map((c) => c + c).join("") : h;
  const n = Number.parseInt(full.slice(0, 6), 16);
  if (!Number.isFinite(n)) return [11, 11, 12];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function escapeXml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function crc32png(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i]!;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, "ascii");
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32png(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

/** Last-resort solid PNG when sharp is unavailable. */
function solidPngBuffer(
  width: number,
  height: number,
  rgb: [number, number, number],
): Buffer {
  const [r, g, b] = rgb;
  const stride = 1 + width * 3;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const row = y * stride;
    raw[row] = 0;
    for (let x = 0; x < width; x++) {
      const i = row + 1 + x * 3;
      raw[i] = r;
      raw[i + 1] = g;
      raw[i + 2] = b;
    }
  }

  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  return Buffer.concat([
    signature,
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", deflateSync(raw)),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

/** Word-wrap for SVG <text> lines (approx by char count). */
function wrapLines(input: string, maxChars: number, maxLines: number): string[] {
  const words = input.replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (next.length > maxChars && cur) {
      lines.push(cur);
      cur = w;
      if (lines.length >= maxLines) break;
    } else {
      cur = next;
    }
  }
  if (lines.length < maxLines && cur) lines.push(cur);
  if (lines.length === maxLines && words.length) {
    const last = lines[maxLines - 1]!;
    if (last.length > maxChars - 1) {
      lines[maxLines - 1] = `${last.slice(0, Math.max(1, maxChars - 1))}…`;
    }
  }
  return lines.slice(0, maxLines);
}

/**
 * Deep branded PNG matching canonical LinkedIn visual DNA
 * (navy atmosphere + cyan tangled lines → beam + caption headline/support).
 * Used when Canva MCP is unavailable / quota-limited — must NEVER look like
 * a flat "text + yellow bar" placeholder.
 */
async function renderMockPng(req: RenderImageRequest): Promise<Buffer> {
  const bg = hexToRgb(req.brief.visualCues?.primaryBg ?? "#050A14");
  const beam = hexToRgb(
    (req.brief.visualCues as { beam?: string } | undefined)?.beam ?? "#00D4FF",
  );
  const support = hexToRgb(
    (req.brief.visualCues as { supportType?: string } | undefined)?.supportType ??
      "#7EB8E8",
  );
  const text = hexToRgb(req.brief.visualCues?.text ?? "#FFFFFF");
  const { width, height } = req.dimensions;
  const sharpMod = await loadSharp();

  if (!sharpMod) {
    return solidPngBuffer(width, height, bg);
  }

  const sharp = sharpMod.default;
  // Prefer explicit headline/support from prompt label; strip generic placeholders.
  let headlineRaw = req.label.replace(/\s+/g, " ").trim();
  if (
    !headlineRaw ||
    /^before\b/i.test(headlineRaw) ||
    /^after\b/i.test(headlineRaw) ||
    /messy state/i.test(headlineRaw) ||
    /wired state/i.test(headlineRaw)
  ) {
    headlineRaw = "ESCAPE THE THEATRE TRAP";
  }
  const headline = headlineRaw.toUpperCase();
  // Prefer explicit supportLine; else pull from the long prompt.
  const supportMatch = req.prompt.match(
    /Supporting (?:copy hint|line)[^:]*:\s*([^\n]+)/i,
  );
  const supportRaw = (req.supportLine || supportMatch?.[1] || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120);
  const charBudget = width >= 1100 ? 22 : 18;
  const lines = wrapLines(headline, charBudget, 4);
  const fontSize = Math.round(width * (lines.length > 2 ? 0.052 : 0.064));
  const lineH = Math.round(fontSize * 1.15);
  const startY = Math.round(height * 0.18);
  const textNodes = lines
    .map(
      (line, i) =>
        `<text x="${Math.round(width * 0.07)}" y="${startY + i * lineH}" fill="rgb(${text.join(",")})"
    font-family="Helvetica Neue, Helvetica, Arial, sans-serif" font-size="${fontSize}" font-weight="800" letter-spacing="1">${escapeXml(line)}</text>`,
    )
    .join("\n");

  const supportLines = supportRaw
    ? wrapLines(supportRaw, Math.round(charBudget * 1.35), 3)
    : [];
  const supportSize = Math.round(width * 0.028);
  const supportStartY = Math.round(height * 0.78);
  const supportNodes = supportLines
    .map(
      (line, i) =>
        `<text x="${Math.round(width * 0.07)}" y="${supportStartY + i * Math.round(supportSize * 1.35)}" fill="rgb(${support.join(",")})"
    font-family="Helvetica Neue, Helvetica, Arial, sans-serif" font-size="${supportSize}" font-weight="500" opacity="0.92">${escapeXml(line)}</text>`,
    )
    .join("\n");

  // Match reference DNA: dense chaos filaments (left) → focal node → clean beam into
  // perspective corridor (right). Soft bloom + vignette for depth.
  const cx = width * 0.48;
  const cy = height * 0.52;
  const beamX2 = width * 0.96;
  const filaments: string[] = [];
  // Deterministic pseudo-random tangle (many overlapping curves → depth)
  let seed = 7;
  const rnd = () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed / 0x7fffffff;
  };
  for (let i = 0; i < 42; i++) {
    const sx = 0.02 + rnd() * 0.38;
    const sy = 0.12 + rnd() * 0.76;
    const midX = sx + 0.08 + rnd() * 0.18;
    const midY = sy + (rnd() - 0.5) * 0.35;
    const mid2X = midX + 0.06 + rnd() * 0.12;
    const mid2YFrac = 0.52 + (sy - 0.52) * 0.35 + (rnd() - 0.5) * 0.08;
    const x0 = width * sx;
    const y0 = height * sy;
    const op = 0.22 + rnd() * 0.55;
    const sw = Math.max(0.8, width * (0.001 + rnd() * 0.0028));
    filaments.push(
      `<path d="M ${x0.toFixed(1)} ${y0.toFixed(1)} C ${(width * midX).toFixed(1)} ${(height * midY).toFixed(1)} ${(width * mid2X).toFixed(1)} ${(height * mid2YFrac).toFixed(1)} ${cx} ${cy}" fill="none" stroke="rgb(${beam.join(",")})" stroke-width="${sw.toFixed(2)}" opacity="${op.toFixed(2)}"/>`,
    );
  }
  // Perspective corridor vanishing into the right (architecture trap escape)
  const vanishX = width * 0.9;
  const vanishY = cy;
  const mouthL = width * 0.62;
  const mouthT = height * 0.22;
  const mouthB = height * 0.82;
  const mouthR = width * 0.78;
  const wall = `rgb(${Math.min(255, bg[0] + 28)},${Math.min(255, bg[1] + 34)},${Math.min(255, bg[2] + 52)})`;
  const wallDeep = `rgb(${Math.max(0, bg[0] - 2)},${Math.max(0, bg[1] + 4)},${Math.max(0, bg[2] + 14)})`;

  const svg = `
<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <radialGradient id="atmos" cx="42%" cy="48%" r="78%">
      <stop offset="0%" stop-color="rgb(${Math.min(255, bg[0] + 32)},${Math.min(255, bg[1] + 42)},${Math.min(255, bg[2] + 68)})"/>
      <stop offset="42%" stop-color="rgb(${bg.join(",")})"/>
      <stop offset="100%" stop-color="rgb(0,0,4)"/>
    </radialGradient>
    <linearGradient id="floorGrad" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="rgb(${bg.join(",")})" stop-opacity="0"/>
      <stop offset="100%" stop-color="rgb(${Math.min(255, bg[0] + 18)},${Math.min(255, bg[1] + 22)},${Math.min(255, bg[2] + 36)})" stop-opacity="0.55"/>
    </linearGradient>
    <linearGradient id="beamCore" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="rgb(${beam.join(",")})" stop-opacity="0.2"/>
      <stop offset="18%" stop-color="rgb(${beam.join(",")})" stop-opacity="1"/>
      <stop offset="100%" stop-color="rgb(180,240,255)" stop-opacity="0.85"/>
    </linearGradient>
    <linearGradient id="beamSoft" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="rgb(${beam.join(",")})" stop-opacity="0"/>
      <stop offset="25%" stop-color="rgb(${beam.join(",")})" stop-opacity="0.45"/>
      <stop offset="100%" stop-color="rgb(${beam.join(",")})" stop-opacity="0.15"/>
    </linearGradient>
    <filter id="bloom" x="-50%" y="-50%" width="200%" height="200%">
      <feGaussianBlur stdDeviation="${Math.round(width * 0.014)}" result="b"/>
      <feMerge><feMergeNode in="b"/><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
    <filter id="softGlow" x="-40%" y="-40%" width="180%" height="180%">
      <feGaussianBlur stdDeviation="${Math.round(width * 0.006)}" result="b"/>
      <feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
    <radialGradient id="vignette" cx="50%" cy="50%" r="72%">
      <stop offset="55%" stop-color="rgb(0,0,0)" stop-opacity="0"/>
      <stop offset="100%" stop-color="rgb(0,0,0)" stop-opacity="0.72"/>
    </radialGradient>
  </defs>
  <rect width="100%" height="100%" fill="url(#atmos)"/>
  <!-- subtle floor plane -->
  <rect x="0" y="${height * 0.55}" width="${width}" height="${height * 0.45}" fill="url(#floorGrad)"/>
  <!-- perspective corridor (right) -->
  <polygon points="${mouthL},${mouthT} ${vanishX},${vanishY - height * 0.04} ${vanishX},${vanishY + height * 0.04} ${mouthL},${mouthB}"
    fill="${wallDeep}" opacity="0.85"/>
  <polygon points="${mouthL},${mouthT} ${mouthR},${mouthT + height * 0.06} ${vanishX},${vanishY - height * 0.04}"
    fill="${wall}" opacity="0.5"/>
  <polygon points="${mouthL},${mouthB} ${mouthR},${mouthB - height * 0.06} ${vanishX},${vanishY + height * 0.04}"
    fill="${wall}" opacity="0.35"/>
  <!-- recessed wall planes for depth -->
  <line x1="${mouthL}" y1="${mouthT}" x2="${vanishX}" y2="${vanishY - height * 0.04}" stroke="rgb(${beam.join(",")})" stroke-opacity="0.12" stroke-width="1"/>
  <line x1="${mouthL}" y1="${mouthB}" x2="${vanishX}" y2="${vanishY + height * 0.04}" stroke="rgb(${beam.join(",")})" stroke-opacity="0.1" stroke-width="1"/>
  <line x1="${mouthR}" y1="${mouthT + height * 0.08}" x2="${mouthR}" y2="${mouthB - height * 0.08}" stroke="${wall}" stroke-opacity="0.55" stroke-width="${Math.max(2, width * 0.004)}"/>
  <!-- dense chaos filaments -->
  <g filter="url(#softGlow)" opacity="0.95">${filaments.join("\n")}</g>
  <!-- soft beam halo + core beam -->
  <line x1="${cx}" y1="${cy}" x2="${beamX2}" y2="${cy}"
    stroke="url(#beamSoft)" stroke-width="${Math.max(28, width * 0.055)}" stroke-linecap="round" filter="url(#bloom)"/>
  <line x1="${cx}" y1="${cy}" x2="${beamX2}" y2="${cy}"
    stroke="url(#beamCore)" stroke-width="${Math.max(5, width * 0.014)}" stroke-linecap="round" filter="url(#bloom)"/>
  <circle cx="${cx}" cy="${cy}" r="${Math.max(10, width * 0.018)}" fill="rgb(220,250,255)" opacity="0.95" filter="url(#bloom)"/>
  <circle cx="${cx}" cy="${cy}" r="${Math.max(4, width * 0.008)}" fill="rgb(255,255,255)" opacity="0.9"/>
  <!-- vignette last -->
  <rect width="100%" height="100%" fill="url(#vignette)"/>
  ${textNodes}
  ${supportNodes}
</svg>`;

  return sharp(Buffer.from(svg)).png().toBuffer();
}

async function resizeToTarget(
  input: Buffer,
  dimensions: ImageDimensions,
): Promise<Buffer> {
  const sharpMod = await loadSharp();
  if (!sharpMod) return input;
  return sharpMod
    .default(input)
    .resize(dimensions.width, dimensions.height, {
      fit: "cover",
      position: "centre",
    })
    .png()
    .toBuffer();
}

async function renderOpenAiImage(
  req: RenderImageRequest,
  cfg: AppConfig,
): Promise<RenderImageResult> {
  if (!cfg.openaiApiKey) {
    throw new Error("OPENAI_API_KEY required for IMAGE_PROVIDER=openai");
  }

  const model = cfg.openaiImageModel || "gpt-image-1";
  const apiSize = openaiApiSize(req.aspectMode);
  const body: Record<string, unknown> = {
    model,
    prompt: req.prompt.slice(0, 3900),
    n: 1,
    size: apiSize,
  };

  if (model.startsWith("dall-e")) {
    body.response_format = "b64_json";
    body.quality = "standard";
  } else {
    body.output_format = "png";
  }

  const res = await fetch("https://api.openai.com/v1/images/generations", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${cfg.openaiApiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`OpenAI Images API ${res.status}: ${errText.slice(0, 500)}`);
  }

  const json = (await res.json()) as {
    data?: Array<{ b64_json?: string; url?: string }>;
  };
  const item = json.data?.[0];
  if (!item) throw new Error("OpenAI Images API returned empty data");

  let buffer: Buffer;
  if (item.b64_json) {
    buffer = Buffer.from(item.b64_json, "base64");
  } else if (item.url) {
    const imgRes = await fetch(item.url);
    if (!imgRes.ok) {
      throw new Error(`Failed to download image URL: ${imgRes.status}`);
    }
    buffer = Buffer.from(await imgRes.arrayBuffer());
  } else {
    throw new Error("OpenAI Images API item missing b64_json and url");
  }

  buffer = await resizeToTarget(buffer, req.dimensions);
  return { buffer, provider: "openai", model, apiSize };
}

export async function renderImage(
  req: RenderImageRequest,
): Promise<RenderImageResult> {
  const cfg = req.cfg ?? getConfig({ dryRun: req.dryRun });
  // Canva MCP is chat-only for design upgrades — still emit postable layered sharp PNGs
  // so Ayrshare/LinkedIn never go text-only. Orchestrator also writes canva-design-brief.json.
  if (cfg.imageProvider === "canva") {
    const buffer = await renderMockPng({ ...req, cfg });
    return { buffer, provider: "canva", model: "sharp-branded-layered" };
  }

  const useMock =
    req.dryRun || cfg.imageProvider === "mock" || !cfg.openaiApiKey;

  if (useMock) {
    const buffer = await renderMockPng(req);
    return { buffer, provider: "mock", model: "sharp-placeholder" };
  }

  try {
    return await renderOpenAiImage(req, cfg);
  } catch (err) {
    console.warn(
      `[images] OpenAI failed, falling back to mock: ${(err as Error).message}`,
    );
    const buffer = await renderMockPng(req);
    return { buffer, provider: "mock", model: "sharp-placeholder-fallback" };
  }
}

export async function writeImageFile(
  absPath: string,
  buffer: Buffer,
): Promise<void> {
  await mkdir(path.dirname(absPath), { recursive: true });
  await writeFile(absPath, buffer);
}
