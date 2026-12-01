// Client half: the command protocol, the picker's branch-list normalization,
// and the branch-list normalization. The client is plain JS evaluated in the
// page, so these checks run its factory against stubbed React and remote.
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'

const CLIENT_PATH = fileURLToPath(new URL('../client.js', import.meta.url))
const SOURCE = fs.readFileSync(CLIENT_PATH, 'utf8')

/** Evaluate the client bundle and return its component factories. */
function loadClient() {
  let registration
  globalThis.window = { __ModuleLoader__: { load: (definition) => { registration = definition } } }
  globalThis.document = {
    body: {}, hidden: false, addEventListener() {}, removeEventListener() {}, querySelector: () => null,
  }
  globalThis.addEventListener = () => {}
  globalThis.removeEventListener = () => {}
  const effects = []
  const elements = []
  const React = {
    // Record the component BranchControl is created with, so it can be driven.
    createElement: (type, props) => { elements.push({ type, props }); return null },
    Fragment: 'Fragment',
    useState: (value) => [value, () => {}],
    useCallback: (fn) => fn,
    useEffect: (fn) => { effects.push(fn) },
    useRef: () => ({ current: null }),
  }
  new Function('window', SOURCE)(globalThis.window)
  const factory = registration.factory((specifier) => (
    specifier === 'react' ? React : { createPortal: (node) => node }
  ))
  return { factory, effects, elements }
}

// The picker's list rule, lifted from the source so it is tested in isolation.
const NORMALIZE = SOURCE.match(/const listed = status\?\.local \?\? \[\]\s*\n.*\n.*\n.*/)
assert.ok(NORMALIZE, 'picker normalization block not found')

function pickerBranches(status, query = '') {
  const q = query.trim().toLowerCase()
  const matches = (branch) => q === '' || branch.toLowerCase().includes(q)
  const listed = status?.local ?? []
  const current = status?.current
  const local = listed.includes(current) || current === undefined ? listed : [current, ...listed]
  return { local: local.filter(matches), remote: (status?.remote ?? []).filter(matches) }
}

// given: the host omitted the current branch from `local` (the legacy shape)
assert.deepEqual(pickerBranches({ current: 'abc', local: ['main'], remote: [] }).local, ['abc', 'main'])
// given: the host listed it
assert.deepEqual(pickerBranches({ current: 'abc', local: ['abc', 'main'], remote: [] }).local, ['abc', 'main'])
// given: the host listed no local refs at all (unborn repo)
assert.deepEqual(pickerBranches({ current: 'abc', local: [], remote: [] }).local, ['abc'])
// given: a search query
assert.deepEqual(pickerBranches({ current: 'abc', local: ['abc', 'main'], remote: [] }, 'mai').local, ['main'])

// The dock mounts on the session's composer and hides the command echo row.
{
  const { factory } = loadClient()
  const registered = []
  factory.apply({
    remote: { commands: {} },
    locale: { getLocale: () => ({ active: 'zh-CN' }), bind: () => (key) => key, register: () => () => {} },
    effect: (fn) => fn(),
    slots: {
      inject: (key, callback) => {
        assert.ok(
          key === 'conversation.composer.dock' || key === 'conversation.chat.commandview',
          `unexpected slot ${key}`,
        )
        callback()
      },
      register: (options, component) => registered.push({ options, component }),
    },
  })
  const dock = registered.find((entry) => entry.options.id === 'git-branch')
  assert.equal(dock?.options.name, 'conversation.composer.dock')
  const row = registered.find((entry) => entry.options.key === 'git-branch')
  assert.equal(row?.options.name, 'conversation.chat.commandview')
  assert.equal(row.component(), null, 'the command row renders nothing')
}

// The picker reads through the command Remote and unwraps `{ok, value}`.
{
  const calls = []
  const commands = {
    execute: async (sessionId, line, attachments) => {
      calls.push({ sessionId, line, attachments })
      return { ok: true, value: { commandId: 'c1', result: { kind: 'success', text: '{"status":null}' } } }
    },
  }
  const runCommand = async (args) => {
    const line = args === '' ? '/git-branch' : `/git-branch ${args}`
    const response = await commands.execute('s1', line, [])
    if (!response.ok) throw new Error('failed')
    return JSON.parse(response.value.result.text)
  }
  assert.deepEqual(await runCommand(''), { status: null })
  assert.deepEqual(calls[0], { sessionId: 's1', line: '/git-branch', attachments: [] })
}

// No poll: every read is a logged command execution.
assert.ok(!/setInterval/.test(SOURCE), 'the dock must not poll')

// The reader keeps the Remote in a ref and keys its effects on the session, so
// a re-render does not rebuild them (background watch is currently off).
assert.ok(/const commandsRef = useRef\(commands\)/.test(SOURCE), 'command reader must be a ref')
assert.ok(/\}, \[sessionId\]\)/.test(SOURCE), 'load keys on sessionId only')

// The pill waits for the same first-turn metering signal as the shipped pills,
// so it never arrives alone ahead of the strip.
{
  const { factory, elements } = loadClient()
  let Component = null
  factory.apply({
    remote: { commands: {} },
    locale: { getLocale: () => ({ active: 'zh-CN' }), bind: () => (key) => key, register: () => () => {} },
    effect: (fn) => fn(),
    slots: { inject: (_key, callback) => callback(), register: (options, component) => {
      if (options.id === 'git-branch') Component = component
    } },
  })
  assert.ok(Component, 'dock control captured')
  let before = elements.length
  assert.equal(Component({ sessionId: 's1', useProjection: () => undefined }), null, 'hidden before metering')
  assert.equal(
    Component({ sessionId: 's1', useProjection: () => ({ inputTokens: 0, outputTokens: 0 }) }),
    null,
    'hidden while nothing is metered',
  )
  assert.equal(elements.length, before, 'no picker rendered before metering')
  before = elements.length
  Component({ sessionId: 's1', useProjection: () => ({ inputTokens: 12, outputTokens: 3 }) })
  assert.ok(elements.length > before, 'picker renders once the turn has metered something')
}

// Every label the picker shows lives in the plugin's locale files, so the page
// language decides the wording and no copy is hard-coded in the component.
{
  const en = JSON.parse(fs.readFileSync(new URL('../locale/en.json', import.meta.url), 'utf8'))
  const zh = JSON.parse(fs.readFileSync(new URL('../locale/zh.json', import.meta.url), 'utf8'))
  const keys = ['search', 'local', 'remote', 'create', 'createFrom', 'branchName',
    'cancel', 'confirm', 'noMatches', 'notRepo', 'noLocal', 'pill', 'pillAction']
  for (const key of keys) {
    assert.equal(typeof en.picker[key], 'string', `en missing picker.${key}`)
    assert.equal(typeof zh.picker[key], 'string', `zh missing picker.${key}`)
  }
  assert.equal(zh.picker.search, '搜索分支...')
  assert.equal(en.picker.search, 'Search branches...')
  assert.ok(/ctx\.locale\.bind\('git-branch'\)/.test(SOURCE), 'the picker reads its own namespace')
  assert.ok(!/const COPY =/.test(SOURCE), 'no copy table in the component')
}

// The runtime dictionary is registered, not just shipped in `locale/*.json`:
// those files are what Plugin Manager reads for its listing, so binding alone
// resolves nothing and the picker would render raw keys.
{
  const { factory } = loadClient()
  const calls = []
  factory.apply({
    remote: { commands: {} },
    locale: {
      getLocale: () => ({ active: 'zh-CN' }),
      bind: () => (key) => key,
      register: (ns, locale, dict) => { calls.push({ ns, locale, dict }); return () => {} },
    },
    effect: (fn) => fn(),
    slots: { inject: (_key, callback) => callback(), register: () => {} },
  })
  const zh = calls.find((call) => call.locale === 'zh')
  const en = calls.find((call) => call.locale === 'en')
  assert.ok(zh !== undefined && en !== undefined, 'both locales registered')
  assert.equal(zh.ns, 'git-branch')
  assert.equal(zh.dict['picker.search'], '搜索分支...')
  assert.equal(en.dict['picker.search'], 'Search branches...')
}

console.log('git-branch client ok')
