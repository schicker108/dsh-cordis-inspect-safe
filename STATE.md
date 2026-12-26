# cordis-inspect-safe — STATE

## 2026-12-26 — v0.1.0 built, installed, live-verified (session for gap #2)

**Gap re-tested, bug still real (dsh 0.2.2-rc.5).** No existing patch found
(web + dshdesktop `cordis.patch.yml`: no inspect overrides; no prior workspace
fix; npm upstream check blocked by sandbox, but the installed sources still
carry the defect). The built-in tools are Creator-mode-only and not mounted in
this profile, so the current build's failure was re-proven by executing the
shipped modules directly: `validateJsonSchemaValue(Service.listService.inputSchema,
'{"service":"session"}', 'input')` → `"input" must be an object` (replay script
kept at `_staging\inspect-bug-retest.mjs`).

**Root cause (all file:line against 0.2.2-rc.5 installed sources):**
1. `dsh-tool-cordis/src/index.ts:56` — parameter declared `input: { type: 'json' }`.
2. `dsh-tools/src/schema.ts:362-365` — `json` compiles to an unconstrained node;
   the model-visible schema has NO `type` for `input` (verified via
   `projectToolSchema`), so function-calling providers routinely send it
   JSON-encoded as a string (or null).
3. No coercion exists anywhere in the model→tool argument path
   (`dsh-tools`/`dsh-llm` grep: none).
4. `dsh-cordis-host-runner/src/inspect-registry.ts:277` validates the raw value
   against the provider method's real `inputSchema` (`{type:'object',…}`, root
   path `input`); `dsh-tools/src/json-schema.ts:556` emits exactly the reported
   `"input" must be an object`. Omitted input survives (`input ?? {}`) — hence
   "catalog dumps work, parameterized queries never do".

**Fix shape:** zero-dependency bundle registering two global tools that reuse
the already-mounted `cordisInspect` service; `input` accepted as object |
JSON-string | null/"" (decoded here), model-visible schema advertises
`oneOf:[object,string,null]`. No harness code or profile patch touched.

**Verification (all real calls on this host, 2026-12-26):**
- Unit: `.verify/cordis-inspect-safe.test.mjs` — 12/12.
- Install: `plugin_manager install_bundle` → `applied`, no warnings; loader row
  `include:cordis-inspect-safe` mounted; tools callable in-session immediately.
- Live: `Config.listConfigs {name:"@local/cordis-inspect-safe"}` (object input)
  → entry row; `Service.listService {service:"sessionPersistence"}`
  (**string-encoded** input) → exact contract + referencedTypes;
  `Slots.listSubTree {root:"shell.overlay"}` (**string-encoded**, client
  platform) → `selected` with occupants + catalog; omitted/`{}` inputs →
  directories. The exact previously-unreachable query classes now work.

**Retirement condition:** delete once a DSH release fixes the built-in
parameter projection/validation (watch upgrade-guide + `inputSchema` shape).

**Publish status:** local `@local` bundle only — no git remote yet; to publish,
create a repo and follow `_plugins\session-tree\docs\PUBLISHING.md` pattern.
