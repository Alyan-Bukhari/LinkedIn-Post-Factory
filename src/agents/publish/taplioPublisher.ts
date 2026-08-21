/**
 * Taplio publish path.
 *
 * Taplio MCP (`user-taplio`) is Cursor-chat OAuth today. When TAPLIO_MCP=1,
 * Express treats Taplio as the preferred publish via — but live posting still
 * happens in Agent chat unless a Node Taplio client is wired later.
 *
 * For now: return a structured "open Taplio / download package" result so the
 * UI never falls through to Ayrshare.
 */

import type { LinkedInStaticPostPackage, PublishResult } from "../../types.js";
import { isTaplioPublishAvailable } from "../../config.js";
import { saveDownloadPackage } from "./downloadPackage.js";

export const TAPLIO_PUBLISH_AGENT = "TaplioPublisher";

export async function publishViaTaplio(args: {
  package: LinkedInStaticPostPackage;
  images: Array<{ path: string; url?: string }>;
  jobId?: string;
}): Promise<PublishResult> {
  const download = await saveDownloadPackage({
    package: args.package,
    images: args.images,
    jobId: args.jobId,
  });

  const available = isTaplioPublishAvailable();

  return {
    ...download,
    ok: true,
    dryRun: true,
    mode: "taplio",
    agentRan: TAPLIO_PUBLISH_AGENT,
    message: available
      ? "Package ready for Taplio — open Taplio (or Cursor user-taplio MCP) with caption + PNGs. Node Taplio live-post is not wired; chat MCP can schedule."
      : "Taplio MCP not marked available (set TAPLIO_MCP=1 after OAuth). Download package saved — post manually or authenticate Taplio in Cursor.",
    manifest: {
      ...(download.manifest ?? {}),
      mode: "taplio",
      taplioAvailable: available,
      hint: "Cursor Agent: use user-taplio MCP after mcp_auth to schedule/post.",
    },
  } as PublishResult;
}
