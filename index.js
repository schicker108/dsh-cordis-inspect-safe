/**
 * Host half of @local/cordis-inspect-safe — a tolerant twin of the built-in
 * `cordis_inspect_list` / `cordis_inspect_query` tools (workspace gap
 * `publishable-tools.md` item #2).
 *
 * Root cause of the built-in dead end (verified against dsh 0.2.2-rc.5):
 *  - `dsh-tool-cordis` declares its `input` parameter as `type: 'json'`, which
 *    `dsh-tools` projects to the model as an UNTYPED schema node (only a
 *    `description`). Function-calling providers therefore routinely emit the
 *    nested argument as a JSON-encoded string (or `null`).
 *  - Nothing in the model→tool path coerces it back, so
 *    `CordisInspectRegistryService.validateInput()` (dsh-cordis-host-runner
 *    inspect-registry.ts) validates that string against the provider method's
 *    real `inputSchema` (`{type:'object',…}`, root path `input`) and fails
 *    with exactly `"input" must be an object` — for every parameterized query.
 *
 * These tools keep the same namespaced API but accept `input` as a real JSON
 * object, a JSON-encoded string, or null/"" (treated as omitted), and the
 * model-visible schema advertises object|string|null so providers steer
 * toward a real object. Read-only: it only ever calls the registry's
 * `list()` / `query()`.
 */

/** Normalize the tolerant `input` argument to what the registry expects. */
export function normalizeInput(raw) {
  if (raw === undefined || raw === null) return undefined
  if (typeof raw === 'string') {
    const text = raw.trim()
    if (text === '') return undefined
    let parsed
    try {
      parsed = JSON.parse(text)
    } catch (e) {
      throw new Error(`input string is not valid JSON (${e && e.message ? e.message : e}). Send the query input object itself, or that object JSON-encoded as a string.`)
    }
    return parsed === null ? undefined : assertJsonObject(parsed)
  }
  return raw
}

/** Same early rejection as the upstream fix branch (fce52dae83): a JSON string
 *  must encode an object — scalars and arrays get a direct, actionable message
 *  instead of the registry's blunt `"input" must be an object`. */
function assertJsonObject(parsed) {
  if (typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Cordis inspect query input must be a JSON object; a JSON-encoded string must encode an object.')
  }
  return parsed
}

const INPUT_DESCRIPTION = 'Optional query input. Prefer a real JSON object matching the method input schema; a JSON-encoded string of that object is also accepted and decoded. Omit it (or null) for methods that need no input.'

const queryParameters = {
  type: 'object',
  properties: {
    platform: { type: 'string', enum: ['host', 'client'], description: 'Runtime platform that owns the Provider.' },
    provider: { type: 'string', description: 'Exact Provider ID returned by cordis_inspect_list_safe.' },
    method: { type: 'string', description: 'Exact method name declared by the Provider manifest.' },
    input: {
      oneOf: [
        { type: 'object', description: 'Query input object matching the method input schema.' },
        { type: 'string', description: 'The same object JSON-encoded as a string.' },
        { type: 'null', description: 'No input (same as omitting).' },
      ],
      description: INPUT_DESCRIPTION,
    },
  },
  required: ['platform', 'provider', 'method'],
  additionalProperties: false,
}

export function apply(ctx) {
  ctx.inject(['tools', 'cordisInspect'], (ictx) => {
    const tools = ictx.tools || (typeof ictx.get === 'function' ? ictx.get('tools') : undefined)
    const inspect = ictx.cordisInspect || (typeof ictx.get === 'function' ? ictx.get('cordisInspect') : undefined)
    if (!tools || typeof tools.register !== 'function' || !inspect) return

    tools.register({
      name: 'cordis_inspect_list_safe',
      description:
        'List every Cordis Inspect Provider known to the Host — local Host Providers plus the latest manifests '
        + 'synchronized from the Client — each with its platform, purpose, read-only methods, and input/output '
        + 'schemas. Tolerant twin of the built-in cordis_inspect_list (works even where that tool is not mounted); '
        + 'call it before cordis_inspect_query_safe and never guess provider or method names. Read-only.',
      parameters: { type: 'object', properties: {}, additionalProperties: false },
      output: {
        schema: { type: 'string' },
        render: (_args, value) => [{ type: 'text', text: value }],
      },
      timeoutMs: 10_000,
      isConcurrencySafe: () => true,
      execute() {
        return JSON.stringify({ providers: inspect.list() }, null, 2)
      },
      presentCall: () => ({ card: 'generic', kind: 'read', title: 'List Cordis Inspect Providers (safe)' }),
    })

    tools.register({
      name: 'cordis_inspect_query_safe',
      description:
        'Run a read-only query declared by a Cordis Inspect Provider — the tolerant twin of the built-in '
        + 'cordis_inspect_query. platform, provider, and method must come from cordis_inspect_list_safe. The input '
        + 'argument accepts a real JSON object OR the same object JSON-encoded as a string, so parameterized lookups '
        + '(exact Service contracts, one Config schema, single Client slot trees) work even when the model encodes '
        + 'nested JSON as a string. Host queries run locally; Client queries wait for a connected page. Read-only.',
      parameters: queryParameters,
      output: {
        schema: { type: 'string' },
        render: (_args, value) => [{ type: 'text', text: value }],
      },
      timeoutMs: 60_000,
      isConcurrencySafe: () => true,
      async execute(args, exec) {
        if (args === null || typeof args !== 'object' || Array.isArray(args)) throw new Error('arguments must be an object')
        const { platform, provider, method } = args
        if (platform !== 'host' && platform !== 'client') throw new Error('platform must be "host" or "client"')
        if (typeof provider !== 'string' || provider === '') throw new Error('provider must be a non-empty string')
        if (typeof method !== 'string' || method === '') throw new Error('method must be a non-empty string')
        const input = normalizeInput(args.input)
        const agent = exec && exec.agent
        if (!agent) throw new Error('Cordis inspection requires an Agent-backed session')
        const data = await inspect.query(platform, provider, method, input, agent, exec.signal)
        return JSON.stringify({ platform, provider, method, data }, null, 2)
      },
      presentCall: (args) => ({
        card: 'generic',
        kind: 'read',
        title: `Query Cordis ${args?.platform ?? '?'}.${args?.provider ?? '?'}.${args?.method ?? '?'}`,
        rawInput: args,
      }),
    })
  })
}
