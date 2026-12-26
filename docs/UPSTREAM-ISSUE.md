# Upstream issue draft — `deepseek-ai/deepseek-harness` (apps/cli)

> **FILED 2026-12-26** as
> [Discussion #16655](https://github.com/deepseek-ai/deepseek-harness/discussions/16655)
> (category General — the repo disabled Issues; CONTRIBUTING.md routes bug reports
> to Discussions). Kept here as the source of truth for the patch appendix.
>
> **ANSWERED 2026-12-26** ([comment 20776609](https://github.com/deepseek-ai/deepseek-harness/discussions/16655#discussioncomment-20776609)):
> confirmed alive on master (0.4.0-alpha.2, tools unified into `cordis_inspect`);
> a fix with our exact `oneOf[object,string,null]` + boundary-normalization design
> sits on `aturzone/deepseek-harness` branch `fix/cordis-inspect-json-string-input`
> (`fce52dae83`, publicly auditable, verified by execution, tracked internally as
> #15491) — unmerged only because the repo accepts no external PRs. Retirement of
> the workaround bundle now hinges on a **release** carrying that branch.

> Paste-ready as a GitHub issue. All file:line references verified against the
> published `@deepseek-ai/dsh@0.2.2-rc.5` sources.

---

**Title:** `cordis_inspect_query` rejects every parameterized `input` — `type:'json'` projects to an untyped schema node, providers stringify it, registry answers `"input" must be an object`

**Labels:** bug, tools

## Summary

`cordis_inspect_query` (the `cordis_inspect_list`/`query` inspect pair from
`@deepseek-ai/dsh-tool-cordis`) works only for calls that **omit** `input`.
Every call that supplies one fails with:

```text
host Cordis inspect Service.listService rejected input: "input" must be an object
```

even when the caller intends a perfectly valid object. Observed 5/5 with
`input`, 0/5 without, on host and client providers alike, across providers —
function-calling models serialize the nested argument as a **JSON-encoded
string** because the tool's advertised schema gives `input` no type at all.
Parameterized inspect queries (exact Service contract, one Config schema, one
Client slot tree) are unreachable from sessions; only the no-arg directory
dumps work.

## Root cause (four hops, 0.2.2-rc.5)

1. **`dsh-tool-cordis` `src/index.ts:56`** — the parameter is declared
   `input: { type: 'json', description: ... }` (the "author-only unconstrained
   lossless JSON node").
2. **`dsh-tools` `src/schema.ts:362-365`** — `case 'json'` compiles to
   `{ ...compileAnnotationFields(spec) }`, i.e. an **untyped** JSON-schema
   node: what the model actually sees for `input` is
   `{"description":"Optional query input."}` with no `type` keyword
   (verified by projecting the live tool schema).
3. **Model/adapter boundary** — with no advertised type, function-calling
   providers routinely emit the nested value as a JSON-encoded string (or
   `null`). There is **no coercion anywhere** in the model→tool argument path
   (`parseArguments` in `dsh-tools/src/pipeline.ts:67` is the only parse site).
4. **`dsh-cordis-host-runner` `src/inspect-registry.ts:277`** —
   `validateInput()` validates the raw value against the provider method's
   real `inputSchema` (`{type:'object', ...}`, root path `input`); the
   validator (`dsh-tools/src/json-schema.ts:556`) emits exactly the reported
   `"input" must be an object`.

The registry check is **correct** — it is the provider contract. The defect is
that the tool advertises a value the transport then lossily encodes, and the
error text names the symptom without hinting at the encoding, so the model
retries identically (hence 5/5). Calls without `input` survive only because of
the `input ?? {}` fallback.

## Reproduction

Live (Creator-mode session): ask the agent to inspect the exact contract of
the `sessionPersistence` service via `cordis_inspect_query` with
`{"platform":"host","provider":"Service","method":"listService","input":{"service":"sessionPersistence"}}`.
Any provider that serializes nested JSON as a string reproduces it every time.

Deterministic, no model needed — replay the shipped validators:

```js
import { validateJsonSchemaValue } from '@deepseek-ai/dsh-tools/lib/index.js'
const inputSchema = { type: 'object', properties: { service: { type: 'string' } }, additionalProperties: false }
validateJsonSchemaValue(inputSchema, '{"service":"sessionPersistence"}', 'input')
// → ['"input" must be an object']        // stringified: fails
validateJsonSchemaValue(inputSchema, { service: 'sessionPersistence' }, 'input')
// → []                                    // real object: passes
```

## Proposed fix A — tool-local (recommended)

The tool that owns the loose parameter should own the normalization. The
authoring DSL already has `oneOf` (`dsh-tools/src/schema.ts:81`
`OneOfValueSchemaSpec`, and `type: 'null'` at `:54`), so this is native
vocabulary. The attached **`upstream-fix.patch`** (generated with `git diff`
against the published `@deepseek-ai/dsh-tool-cordis@0.2.2-rc.5` sources;
apply-verified: `git apply --check` and `git apply` both exit `0` on the
published tree, 3 hunks) does exactly this in `src/index.ts`:

1. **Type the parameter** — the projected model schema gets a real
   `oneOf:[object,string,null]` instead of the untyped node:

```diff
-      input: { type: 'json', description: 'Optional query input; it must satisfy the method input schema.' },
+      input: {
+        oneOf: [
+          { type: 'object', additionalProperties: true },
+          { type: 'string' },
+          { type: 'null' },
+        ],
+        description: 'Optional query input. Prefer a real JSON object matching the method input schema; '
+          + 'the same object JSON-encoded as a string is also accepted and decoded. '
+          + 'Omit it (or null) for methods that need no input.',
+      },
```

2. **Normalize at the Tool boundary** — a new helper plus one call-site change:

```ts
/** Providers routinely serialize this Tool's nested `input` argument as JSON text,
 *  and every Inspect Provider method declares an object `inputSchema`. Decode a
 *  string encoding here, at the Tool boundary, so the registry always receives the
 *  object shape its schema validation and `input ?? {}` fallback already assume. */
function normalizeInspectInput(raw: unknown): Record<string, unknown> | undefined {
  let value: unknown = raw
  if (typeof value === 'string') {
    if (value.trim() === '') return undefined
    try {
      value = JSON.parse(value)
    } catch {
      throw new Error('"input" string is not valid JSON; send the query input object itself, or that object JSON-encoded')
    }
  }
  if (value === null) return undefined
  return value as Record<string, unknown>
}
```

```diff
         args.method,
-        args.input,
+        normalizeInspectInput(args.input),
         requireAgent(exec),
```

Apply from the package root with `git apply upstream-fix.patch` (adjust `-p`
for the monorepo layout). Honest boundary: the patch is **apply-verified, not
compiled** — the published package carries no toolchain, so type-check and
tests are exactly what the test plan below asks CI to do after applying.

The typed union also **steers**: with `object|string|null` advertised,
providers stop inventing the encoding, and the string branch makes the
already-observed encoding legal instead of fatal. The registry's
`validateInput` stays untouched — it remains the contract checkpoint (a bad
key or type still fails there, now as the only meaningful failure mode).

## Proposed fix B — framework defense (optional, low-risk)

When `validateJsonSchemaValue` rejects a **string where `type:'object'` was
required** at a tool-argument root, append a directive to the violation, e.g.
`"input" must be an object (a JSON-encoded string was received — send the
structured value itself)`. This does not change any verdict; it just breaks the
blind-retry loop every tool can fall into today.

Considered and rejected: coercing string→object generically in `validateArgs`
— silently mutating typed arguments across every tool trades a loud failure
for a quiet one.

## Expected test additions

- unit: `normalizeInspectInput` over object / JSON-string / `""` / `null` / bad-JSON.
- unit: projected model schema for `input` now has `oneOf` (no untyped node).
- live: `Service.listService` with `{"service":"sessionPersistence"}` (both
  encodings) returns the exact contract; `Slots.listSubTree` with
  `{"root":"<live slot>"}` returns `selected.available: true`; the no-arg
  directory behaviour is unchanged.

## Notes

- Reported from the field 2026-12-12, re-verified identical on 2026-12-26
  (0.2.2-rc.5). A public workaround bundle exists meanwhile
  (`@local/cordis-inspect-safe`, same normalization); it should be retired
  when this lands — then the built-in tools become the working pair again.
