/**
 * Download-package publish mode — no network post.
 * Saves caption + image paths for manual LinkedIn / Taplio posting.
 */

import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { PROJECT_ROOT } from "../../config.js";
import type { LinkedInStaticPostPackage, PublishResult } from "../../types.js";

export const DOWNLOAD_PACKAGE_AGENT = "DownloadPackage";

export interface DownloadPackageArgs {
  package: LinkedInStaticPostPackage;
  images: Array<{ path: string; url?: string }>;
  jobId?: string;
}

export async function saveDownloadPackage(
  args: DownloadPackageArgs,
): Promise<PublishResult> {
  const imagePaths = args.images.map((img) =>
    path.isAbsolute(img.path) ? img.path : path.join(PROJECT_ROOT, img.path),
  );

  let jobId = args.jobId;
  if (!jobId && imagePaths[0]) {
    const m = imagePaths[0].match(/output[/\\]images[/\\]([^/\\]+)/);
    jobId = m?.[1];
  }
  jobId = jobId || `pkg_${Date.now()}`;

  const outDir = path.join(PROJECT_ROOT, "output", "images", jobId);
  await mkdir(outDir, { recursive: true });

  const captionPath = path.join(outDir, "caption.txt");
  const packagePath = path.join(outDir, "publish-package.json");

  const firstComment = args.package.firstComment ?? "";
  const captionBundle = [
    args.package.caption.trim(),
    "",
    args.package.hashtags?.length
      ? args.package.hashtags.map((h) => (h.startsWith("#") ? h : `#${h}`)).join(" ")
      : "",
    "",
    firstComment ? `--- first comment ---\n${firstComment}` : "",
  ]
    .filter((line, i, arr) => !(line === "" && arr[i - 1] === ""))
    .join("\n")
    .trim();

  await writeFile(captionPath, `${captionBundle}\n`, "utf8");

  const relImages = args.images.map((img) => {
    const p = img.path.replace(/\\/g, "/");
    const rel = p.includes("output/images/")
      ? p.slice(p.indexOf("output/images/"))
      : p;
    return {
      path: rel,
      url: img.url ?? `/${rel}`,
    };
  });

  const payload = {
    mode: "download",
    jobId,
    caption: args.package.caption,
    firstComment,
    hashtags: args.package.hashtags ?? [],
    images: relImages,
    captionFile: `output/images/${jobId}/caption.txt`,
    packageFile: `output/images/${jobId}/publish-package.json`,
    instructions: [
      "Download / open the PNG thumbnails below.",
      "Copy the caption (and optional first comment).",
      "Post manually on LinkedIn, or paste into Taplio.",
    ],
  };

  await writeFile(packagePath, JSON.stringify(payload, null, 2), "utf8");

  return {
    ok: true,
    dryRun: true,
    mode: "download",
    linkedin_post_url: null,
    linkedin_post_id: null,
    upload_results: relImages.map((img) => ({
      localPath: img.path,
      ok: true,
      dryRun: true,
      skipped: true,
      skipReason: "download_package",
    })),
    message:
      "Saved download package — copy caption + attach PNGs on LinkedIn (or open Taplio). No network publish.",
    agentRan: DOWNLOAD_PACKAGE_AGENT,
    paths: {
      caption: `output/images/${jobId}/caption.txt`,
      package: `output/images/${jobId}/publish-package.json`,
      images: relImages.map((i) => i.path),
      jobId,
    },
    manifest: {
      generatedImageCount: relImages.length,
      ...payload,
    },
  } as PublishResult;
}
