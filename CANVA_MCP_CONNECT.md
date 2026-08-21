# Canva MCP — connect in Cursor

Use Canva for LinkedIn creative designs from **Cursor Agent chat**. The Factory Express server cannot call Canva MCP directly (OAuth + chat tools). Post Factory still generates copy + local/OpenAI images by default; Canva is the design path in Cursor.

Docs: [Canva MCP](https://www.canva.dev/docs/mcp/) · [Tools](https://www.canva.dev/docs/mcp/tools/)

---

## 1. Config already merged

`~/.cursor/mcp.json` includes (alongside supabase, playwright, taplio, ayrshare):

```json
"Canva": {
  "type": "stdio",
  "command": "npx",
  "args": [
    "-y",
    "mcp-remote@latest",
    "https://mcp.canva.com/mcp"
  ]
}
```

A timestamped backup was written as `~/.cursor/mcp.json.bak.YYYYMMDD-HHMMSS` before the merge.

---

## 2. OAuth / first connect

1. Open **Cursor Settings → MCP**.
2. Confirm **Canva** is listed. Click **Refresh** (or fully quit and reopen Cursor if it stays stale).
3. First tool use triggers Canva **OAuth** — sign in with your Canva account and approve.
4. If the server shows `needsAuth`, ask the agent to run Canva `mcp_auth`, or use Cursor’s Connect / Authenticate control.
5. Smoke-test in Agent chat: “List Canva MCP tools” → “Search my recent designs” → optional “Generate a LinkedIn square design for …”.

Eligible Canva plan required for the AI Connector / MCP features you use. See [Canva Help — MCP agent setup](https://www.canva.com/help/mcp-agent-setup/).

---

## 3. Tools useful for LinkedIn designs

Cursor exposes the server as **`user-Canva`** (ready after OAuth). Verified tools include:

| Tool | Role |
|------|------|
| `generate-design` | Create design candidates from a text brief (social posts, etc.) |
| `create-design-from-candidate` | Commit a candidate into an editable Canva design |
| `export-design` | PNG/JPG/PDF download links (call `get-export-formats` first; signed URLs expire) |
| `get-export-formats` | What formats a design supports |
| `resize-design` | Channel resize |
| `search-designs` / `get-design` / `get-design-pages` / `get-design-content` | Find and inspect existing work |
| `start-editing-transaction` → `perform-editing-operations` → `commit-editing-transaction` | Edit copy/layout in Canva |
| `upload-asset-from-url` | Pull brand assets into Canva |
| Brand template tools | `search-brand-templates`, `create-design-from-brand-template`, `list-brand-kits` |

If tools fail with auth errors, run `mcp_auth` on `user-Canva` or reconnect in Cursor Settings → MCP.

Typical LinkedIn flow in chat:

1. Paste the Factory **Canva design brief** (`output/images/<jobId>/canva-design-brief.json`) or run `npx tsx scripts/canva-from-brief.mts <that-file>`.
2. Call `generate-design` with a detailed `query` (brand colors, hook, must-include/avoid).  
   Note: Canva’s `design_type` enum has no `linkedin_post` — closest options are `instagram_post` (1080×1350), `facebook_post`, `twitter_post`, or `poster`. Prefer square/portrait social types, then `resize-design` if needed.
3. `create-design-from-candidate` → polish via editing transaction if needed.
4. `get-export-formats` → `export-design` format `png` → download immediately → `output/images/<jobId>/` for Taplio / LinkedIn / download package.

---

## 4. Factory integration status

| Path | Status |
|------|--------|
| Cursor chat + Canva MCP | **Supported** after OAuth |
| Express `IMAGE_PROVIDER=canva` | **CanvaMcpClient** (stdio mcp-remote) with Cursor-written `canvaPrompt` → PNG under `output/images/<jobId>/` |
| OAuth fallback | Layered PNGs + brief; run `npm run canva:mcp -- <jobId>` or Agent chat |
| Default generator | **Local (Cursor + Canva)** — Ayrshare not on happy path |

**Day-to-day clicks:** see [CANVA_WORKFLOW.md](./CANVA_WORKFLOW.md).

```bash
npm run canva:mcp -- <jobId>
# or print brief only:
npm run canva:brief -- <jobId>
```

### Node auth note

`mcp-remote` stores tokens in `~/.mcp-auth/mcp-remote-*`. Completing Canva OAuth in Cursor usually populates that cache so Express can reuse it. Never commit tokens.

---

## 5. Security

- Never commit OAuth tokens or Canva Connect secrets.
- Do not paste API keys into chat logs.
- Export URLs from `export-design` are short-lived — download promptly; do not store them in git.
