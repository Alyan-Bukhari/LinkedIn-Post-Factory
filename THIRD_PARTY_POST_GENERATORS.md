# Third-party LinkedIn post generators — research note

Sibling research file was not available after polling; this is the pragmatic pick used for integration.

## Decision: **Ayrshare**

| Provider | Generate API | LinkedIn post | MCP / Cursor | Notes |
|----------|--------------|---------------|--------------|-------|
| **Ayrshare** | `/api/generate/post` | `/api/post` platforms=`linkedin` | Yes (`api.ayrshare.com/mcp`) | Best documented create+post + AI generate |
| Late.dev | Scheduling-focused | Yes | Limited | Weaker AI generate docs |
| Typefully | Draft-oriented | Limited API | No clear MCP | More creator-tool than API |
| Predis.ai | Content gen | Unclear public LinkedIn post API | No | Marketing SaaS |
| Taplio | LinkedIn growth | No stable public generate+post API | No | Not API-first |
| Blotato / Upload-Post | Upload helpers | Partial | Sparse docs | Less complete than Ayrshare |

**Why Ayrshare:** one vendor for AI caption generation, LinkedIn publish, Profile-Key multi-tenant, and a Cursor-compatible MCP endpoint. Integration lives under `src/agents/thirdParty/` — see `THIRD_PARTY_SETUP.md`.
