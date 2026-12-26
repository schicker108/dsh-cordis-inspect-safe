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

**Publish status (2026-12-26):** **PUBLISHED** — `github.com/schicker108/dsh-cordis-inspect-safe`
(public, main = `9b1cae4`, tag `v0.1.0` + release, topics `dsh-plugin
deepseek-harness cordis inspection`; marketplace listing = the `dsh-plugin` topic).
Install: `git+https://github.com/schicker108/dsh-cordis-inspect-safe.git`.
Push note: `gh auth setup-git` is now configured; the initial sandboxed push failed
(Git credential child process blocked, Win32 error 5) and succeeded with one
escalated run. Publish metadata: `package.json` repository/homepage/bugs, MIT,
`locale/en.json` meta → `docs/DETAIL.md`, `docs/PUBLISHING.md` runbook. `npm pack --dry-run` ships runtime + locale +
icon + docs + README + LICENSE, excludes `STATE.md`/`.verify/`.
`docs/UPSTREAM-ISSUE.md` is the fix proposal (fix A: `oneOf` projection +
`execute`-side normalization in `dsh-tool-cordis`; fix B: actionable
string-vs-object violation text in the validator) — with an **apply-verified**
`docs/upstream-fix.patch` (3 hunks against the published `dsh-tool-cordis@0.2.2-rc.5`
sources; `git apply --check` + `git apply` both exit 0; regeneration recipe in
`_staging\upstream-patch-build\`). **FILED 2026-12-26:**
<https://github.com/deepseek-ai/deepseek-harness/discussions/16655> (General) —
the upstream repo has Issues **disabled**; CONTRIBUTING.md routes bug reports to
Discussions, so it went there with the full patch inlined as an appendix.
**ANSWERED same day** (comment 20776609, `aturzone` — presumably team: posts on
own repo, cites internal tracking #15491, not in public org member list): bug
confirmed alive on master `22f5e5ba5f` / 0.4.0-alpha.2 where the pair is unified
into `cordis_inspect` (verified from the shipped master sources: `input:
{type:'json'}` at index.ts:36 forwarded unchanged); root cause matches ours.
Fix exists on public fork branch `aturzone/deepseek-harness`
`fix/cordis-inspect-json-string-input` @ `fce52dae83` (audited: identical
`oneOf[object,string,null]` + boundary normalization as our fix A, plus typed
`INSPECT_INVALID_INPUT` that also early-rejects non-object JSON strings/arrays;
23 files incl. docs + snapshot replays; verified by execution; not merged
because external PRs are not accepted). **Replied same day** (comment 20777711 —
diffed the branch, confirmed fix-A alignment, kept the bundle as endorsed interim
workaround, asked whether the branch targets an upcoming 0.4.0 alpha or the stable
cut). **Retirement trigger:** the first DSH release containing that branch.
Until then the bundle stays as the endorsed workaround (it calls the
`cordisInspect` service directly, so the 0.4.0 list/query unification does not
affect it).
**v0.1.1 (2026-12-26):** adopted the branch's early-reject semantics —
`normalizeInput` now rejects strings that decode to scalars/arrays with
"…must be a JSON object…" at the boundary (13/13 checks).
**Watch:** weekly scheduled task `schedule-1517a233-337e-44ff-9c14-74b448fda733`
(mon, this session) checks #16655 for replies and the latest release tag for
`normalizeInspectInput`; on hit it recommends retirement and self-deletes. Repo name note: the 404 check predates the push — the repo was then
created under exactly that planned name.
**Live-refresh boundary (measured):** a fresh subagent right after the toggle still
received the v0.1.0 registry message for `input:"42"` — the running host process
serves the module it loaded at startup, so the v0.1.1 boundary message goes live
with the next host restart. No functional difference meanwhile: valid calls always
worked; only the edge-case wording of the v0.1.0 process differs.


