/**
 * Unit test for @local/cordis-inspect-safe (run: node .verify/cordis-inspect-safe.test.mjs).
 * Drives apply() with a fake tools/cordisInspect context and replays the exact
 * argument encodings that kill the built-in cordis_inspect_query.
 */
import assert from 'node:assert/strict'
import { apply, normalizeInput } from '../index.js'

const registered = new Map()
const queries = []
const inspect = {
  list: () => [{ id: 'Service', methods: [{ name: 'listService' }] }],
  async query(platform, provider, method, input, agent, signal) {
    queries.push({ platform, provider, method, input, hasAgent: !!agent, hasSignal: signal instanceof AbortSignal })
    return { echoed: input === undefined ? '<omitted>' : input }
  },
}
apply({
  inject: (deps, cb) => {
    if (deps.includes('tools') && deps.includes('cordisInspect')) {
      cb({ tools: { register: (d) => registered.set(d.name, d) }, cordisInspect: inspect })
    }
  },
})

let n = 0
const ok = (label, fn) => { fn(); console.log(`ok ${++n} - ${label}`) }
const okAsync = async (label, fn) => { await fn(); console.log(`ok ${++n} - ${label}`) }

const exec = { agent: {}, signal: AbortSignal.timeout(5000) }
const query = registered.get('cordis_inspect_query_safe')
const list = registered.get('cordis_inspect_list_safe')

ok('both tools registered', () => {
  assert.ok(query && list, 'tools missing')
  assert.equal(query.timeoutMs, 60_000)
  assert.equal(typeof query.output.render, 'function')
})

ok('normalizeInput: string JSON -> object', () =>
  assert.deepEqual(normalizeInput('{"service":"session"}'), { service: 'session' }))
ok('normalizeInput: object passthrough', () =>
  assert.deepEqual(normalizeInput({ limit: 5 }), { limit: 5 }))
ok('normalizeInput: null/undefined/empty-string -> undefined', () => {
  assert.equal(normalizeInput(null), undefined)
  assert.equal(normalizeInput(undefined), undefined)
  assert.equal(normalizeInput('   '), undefined)
  assert.equal(normalizeInput('null'), undefined)
})
ok('normalizeInput: invalid JSON string -> clear error', () =>
  assert.throws(() => normalizeInput('{oops'), /input string is not valid JSON/))
ok('normalizeInput: non-object JSON strings rejected early (upstream INSPECT_INVALID_INPUT semantics)', () => {
  assert.throws(() => normalizeInput('42'), /must be a JSON object/)
  assert.throws(() => normalizeInput('"text"'), /must be a JSON object/)
  assert.throws(() => normalizeInput('[1,2]'), /must be a JSON object/)
  assert.deepEqual(normalizeInput('{"a":1}'), { a: 1 })
})

await okAsync('stringified input reaches the registry as a real object (the bug fix)', async () => {
  queries.length = 0
  const out = JSON.parse(await query.execute(
    { platform: 'host', provider: 'Service', method: 'listService', input: '{"service":"session"}' }, exec))
  assert.deepEqual(queries[0].input, { service: 'session' })
  assert.equal(queries[0].hasAgent, true)
  assert.equal(out.data.echoed.service, 'session')
})

await okAsync('real object input passes through untouched', async () => {
  queries.length = 0
  await query.execute({ platform: 'host', provider: 'Config', method: 'listConfigs', input: { limit: 5 } }, exec)
  assert.deepEqual(queries[0].input, { limit: 5 })
})

await okAsync('null and empty-string inputs are treated as omitted', async () => {
  queries.length = 0
  await query.execute({ platform: 'host', provider: 'Tool', method: 'listTools', input: null }, exec)
  await query.execute({ platform: 'host', provider: 'Tool', method: 'listTools', input: '' }, exec)
  await query.execute({ platform: 'host', provider: 'Tool', method: 'listTools' }, exec)
  assert.deepEqual(queries.map(q => q.input), [undefined, undefined, undefined])
})

await okAsync('omitted input is omitted for no-arg methods', async () => {
  queries.length = 0
  await query.execute({ platform: 'host', provider: 'Tool', method: 'listTools' }, exec)
  assert.equal('input' in queries[0], true)
  assert.equal(queries[0].input, undefined)
})

await okAsync('bad encodings fail with attributable messages', async () => {
  await assert.rejects(() => query.execute(
    { platform: 'host', provider: 'Service', method: 'listService', input: '{oops' }, exec),
    /not valid JSON/)
  await assert.rejects(() => query.execute(
    { platform: 'sideways', provider: 'Service', method: 'listService' }, exec),
    /platform must be/)
  await assert.rejects(() => query.execute(
    { platform: 'host', provider: 'Service', method: 'listService' }, { signal: AbortSignal.timeout(1000) }),
    /Agent-backed/)
})

await okAsync('list returns the provider catalog', async () => {
  const out = JSON.parse(await list.execute({}))
  assert.equal(out.providers[0].id, 'Service')
})

ok('model-visible input schema advertises object|string|null', () => {
  const branches = query.parameters.properties.input.oneOf.map(b => b.type)
  assert.deepEqual(branches.sort(), ['null', 'object', 'string'])
})

console.log(`\n${n} checks passed`)
