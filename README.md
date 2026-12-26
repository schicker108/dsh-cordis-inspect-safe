# cordis-inspect-safe

Two read-only tools — `cordis_inspect_list_safe` and `cordis_inspect_query_safe` —
that do what the built-in `cordis_inspect_list` / `cordis_inspect_query` should
do: let any session ask the running Harness about itself (exact Service
contracts, Event modes, plugin Config schemas, live Client slot trees) with a
**parameterized** query.

## The gap this fixes (verified on dsh 0.2.2-rc.5)

Every built-in `cordis_inspect_query` call that passed an `input` failed with
`"input" must be an object`, even when a perfectly valid object was intended —
parameterized inspect queries were unreachable from sessions (workspace
`publishable-tools.md`, gap #2, reported 2026-12-12; re-verified 2026-12-26).

Root cause (all file:line against the installed build):

1. `dsh-tool-cordis` `src/index.ts:56` declares the parameter as
   `input: { type: 'json' }`. `dsh-tools` `src/schema.ts:362-365` compiles that
   author type to an **unconstrained** JSON Schema node — the model sees only
   `{ "description": "Optional query input..." }` with no `type` at all.
2. With no type advertised, function-calling providers routinely serialize the
   nested argument as a **JSON-encoded string** (or send `null`). There is no
   schema-directed coercion anywhere in the model→tool argument path
   (`dsh-tools`/`dsh-llm` grep: none exists).
3. `CordisInspectRegistryService.validateInput()`
   (`dsh-cordis-host-runner` `src/inspect-registry.ts:277`) then validates that
   string against the provider method's real `inputSchema` — which is
   `{ type: 'object', ... }` (`dsh-tool-cordis` `src/providers.ts:111`) — with
   root path `'input'`, and the validator
   (`dsh-tools` `src/json-schema.ts:556`) emits exactly
   `"input" must be an object`.

Only calls that omit `input` entirely survive (`input ?? {}`), which is why
"catalog dumps work, everything else doesn't".

## What this bundle does instead

`cordis_inspect_query_safe` accepts `input` as

- a real JSON object, **or**
- the same object JSON-encoded as a string (decoded here), **or**
- `null` / `""` (treated as omitted);

a string that parses to a number or array is rejected immediately with a direct
message — the same semantics as the upstream fix branch
(`fix/cordis-inspect-json-string-input`, answered on [Discussion #16655](https://github.com/deepseek-ai/deepseek-harness/discussions/16655)).

and its model-visible schema advertises `oneOf: [object, string, null]`, which
steers providers toward sending a real object in the first place. The catalog
tool mirrors the built-in `list` so the pair works in any session, not only
Creator mode. It only calls the same `cordisInspect` service the built-in tools
use — read-only, no new capabilities.

If a future DSH release fixes the built-in parameter validation, retire this
bundle (remove it from the profile via the plugin manager).

## Install

Local folder (this machine): Plugins → Add plugin, or

```
plugin_manager install_bundle  target: D:/DeepseekHarness/_plugins/cordis-inspect-safe
```

Published: `git+https://github.com/schicker108/dsh-cordis-inspect-safe.git`
(Plugins → Add plugin; details in `docs/PUBLISHING.md`).
Bundle tools mount when a session is created — open a new session after install.

## Files

| File | Role |
|---|---|
| `index.js` | Host entry: registers both tools over `ctx.tools` + `ctx.cordisInspect` |
| `cordis.patch.yml` | One `insert:` row mounting `cordis-inspect-safe` |
| `.verify/cordis-inspect-safe.test.mjs` | Unit test — replays the exact failing encodings (12 checks) |
| `docs/` | `UPSTREAM-ISSUE.md` + `upstream-fix.patch` (proposed core fix — apply-verified only, see Verification status), `PUBLISHING.md`, detail page |

## Verification status

**This bundle (what you install):**

- Unit: 12/12 (`node .verify/cordis-inspect-safe.test.mjs`).
- Live (see STATE.md): parameterized `Service.listService` with a **stringified**
  input and a Client slot-tree query, executed from real sessions on this host.

**`docs/upstream-fix.patch` (what you do *not* need):** a courtesy proposal for
the DSH maintainers, shipped so this repo can point at the real fix. It is
verified to *apply* cleanly to the published 0.2.2-rc.5 sources
(`git apply --check` → exit 0, 3 hunks) but has **not been compiled or
type-checked** — that requires the upstream monorepo toolchain, and the issue's
test plan is what a maintainer runs after applying. Installing this bundle
applies nothing to your Harness; the patch is documentation, not a runtime
part of the plugin, and there is no reason to run it against your installation.
