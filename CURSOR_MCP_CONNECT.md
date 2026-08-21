# Cursor MCP vs Factory UI — what connects where

Two separate paths. Do not confuse them.

| Surface | What it uses | Purpose |
|---------|--------------|---------|
| **Factory UI** (`npm run dev` → form) | Ayrshare **REST** via `AYRSHARE_API_KEY` in `.env` | Generator selector: Local / Third-party / Hybrid → generate (+ optional LinkedIn publish) |
| **Cursor Agent chat** | MCP servers in `~/.cursor/mcp.json` | Generate/post from chat via **Taplio** (OAuth) and optionally **Ayrshare MCP** (Bearer API key) |

Factory UI never reads Taplio MCP. Cursor chat never reads the factory’s Generator dropdown. Same Ayrshare *account* key can power both UI REST and Ayrshare MCP, but they are configured in different places.

---

## What was configured in `~/.cursor/mcp.json`

| Server | Status | Notes |
|--------|--------|--------|
| `supabase` | Kept | Existing |
| `playwright` | Kept | Existing |
| `taplio` | Kept | `https://mcp.taplio.com` — **OAuth** (complete in Cursor MCP settings) |
| `ayrshare` | **Added** | `https://api.ayrshare.com/mcp` — Streamable HTTP Action MCP; **no secret written** (Bearer header required for tool calls — see below) |
| `typefully` | Not in file | Optional — see below |

A timestamped backup was created as `~/.cursor/mcp.json.bak.YYYYMMDD-HHMMSS` before edits.

### Taplio MCP status (this session)

Live tool discovery reported `user-taplio` in **error** until OAuth completes. An `mcp_auth` tool is exposed for that server — use it (or Cursor’s MCP “Connect” / login UI) to finish authentication. After OAuth, refresh MCP and confirm tools list.

---

## (a) Finish Taplio OAuth (Cursor chat)

1. Open **Cursor Settings → MCP** (or Features → MCP).
2. Confirm `taplio` is listed. Refresh / restart MCP if stale; fully quit Cursor if tools still fail.
3. Trigger auth: click Connect / Authenticate, or ask the agent to run Taplio `mcp_auth`.
4. Approve the Taplio OAuth / login prompt (sign up or trial at [taplio.com](https://taplio.com/) if needed).
5. In the Taplio dashboard, **connect LinkedIn** (profile and/or company page).
6. Smoke-test in Agent chat: list Taplio tools → draft a LinkedIn post → optional schedule/publish.

---

## Ayrshare MCP (Cursor chat — optional)

Official endpoint (valid): `https://api.ayrshare.com/mcp`  
Docs: [Connect to the MCP Server](https://www.ayrshare.com/docs/additional/mcp-action-connect)

**Auth (required for tool execution):** Bearer API key. `initialize` / `tools/list` may work without a key; every tool call needs:

```http
Authorization: Bearer YOUR_AYRSHARE_API_KEY
```

Optional sub-profile (Business):

```http
Profile-Key: YOUR_PROFILE_KEY
```

**Do not commit real keys.** The entry in `mcp.json` is URL-only. After you have a key, edit **locally** (never commit):

```json
"ayrshare": {
  "url": "https://api.ayrshare.com/mcp",
  "headers": {
    "Authorization": "Bearer YOUR_AYRSHARE_API_KEY"
  }
}
```

Or prefer Cursor env interpolation if your Cursor build resolves headers:

```json
"headers": {
  "Authorization": "Bearer ${env:AYRSHARE_API_KEY}"
}
```

Restart / refresh MCP after changing headers. Invalid key on a tool call → Ayrshare error 403 / code 102 (“API Key not valid”) in the tool result.

---

## (b) Factory UI third-party mode — Ayrshare API key

This is **not** MCP. The UI talks to Ayrshare’s REST API through the factory server.

1. Get an API key from [app.ayrshare.com](https://app.ayrshare.com) → API Key; connect LinkedIn under Social Accounts.
2. In `linkedin-post-factory/.env` (from `.env.example`):

```bash
AYRSHARE_API_KEY=your_primary_api_key
AYRSHARE_DRY_RUN=0          # live; keep 1 for mocks
GENERATOR_ENGINE=third_party  # or leave local and override in UI
PUBLISH_VIA=auto
```

3. Run `npm run dev` → open the form → under **Generator** pick **Third-party** (or **Hybrid**).
4. Generate as usual. Full steps: [THIRD_PARTY_SETUP.md](./THIRD_PARTY_SETUP.md).

---

## Optional: Typefully MCP (API key — do not commit secrets)

```json
"typefully": {
  "url": "https://mcp.typefully.com/mcp",
  "headers": {
    "Authorization": "Bearer YOUR_TYPEFULLY_API_KEY"
  }
}
```

Docs: [Typefully MCP server](https://support.typefully.com/en/articles/13128440-typefully-mcp-server)

## Optional: Buffer

No drop-in hosted MCP URL documented here for Cursor. Use Buffer outside MCP if needed.

## Project-level config

There is no `linkedin-post-factory/.cursor/mcp.json`. Servers live in user `~/.cursor/mcp.json`. Do not delete `supabase`, `playwright`, or `taplio` when editing.

## Related

- Ayrshare UI/CLI setup: [THIRD_PARTY_SETUP.md](./THIRD_PARTY_SETUP.md)
- Vendor comparison: [THIRD_PARTY_POST_GENERATORS.md](./THIRD_PARTY_POST_GENERATORS.md)
- Factory publish notes: [PUBLISH.md](./PUBLISH.md)
