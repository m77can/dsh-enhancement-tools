// Client half: the recent-session rules, the locale-driven labels and times,
// and the sidebar mount contract. Rules run against plain data; the mount is
// checked against a fake DOM shaped like the sidebar's.
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'

const SOURCE = fs.readFileSync(fileURLToPath(new URL('../client.js', import.meta.url)), 'utf8')

/** Evaluate the bundle with stub React and a minimal DOM. */
function loadClient() {
  let registration
  globalThis.window = { __ModuleLoader__: { load: (definition) => { registration = definition } } }
  const effects = []
  const created = []
  const head = { append() {} }
  globalThis.document = {
    head,
    body: {},
    documentElement: { nodeType: 1 },
    createElement: (tag) => {
      const node = {
        tagName: tag.toUpperCase(), dataset: {}, children: [], parentElement: null,
        textContent: '', remove() {}, insertBefore() {},
        querySelector: () => null, closest: () => null,
      }
      created.push(node)
      return node
    },
    querySelector: () => null,
    addEventListener() {}, removeEventListener() {},
  }
  globalThis.Element = class Element {}
  globalThis.HTMLInputElement = class HTMLInputElement extends globalThis.Element {}
  globalThis.MutationObserver = class { observe() {} disconnect() {} }
  globalThis.ResizeObserver = class { observe() {} disconnect() {} }
  globalThis.requestAnimationFrame = () => 0
  globalThis.cancelAnimationFrame = () => {}
  globalThis.setTimeout = globalThis.setTimeout
  const React = {
    createElement: (type, props, ...children) => ({ type, props, children }),
    Fragment: 'Fragment',
    useMemo: (factory) => factory(),
    useRef: (initial) => ({ current: initial }),
    useState: (initial) => [typeof initial === 'function' ? initial() : initial, () => {}],
    useEffect: (effect) => { effects.push(effect) },
    useSyncExternalStore: (_subscribe, getSnapshot) => getSnapshot(),
  }
  const portals = []
  const ReactDOM = {
    createPortal: (node, target) => { portals.push({ node, target }); return { node, target } },
  }
  new Function('window', SOURCE)(globalThis.window)
  const factory = registration.factory((specifier) => {
    if (specifier === 'react') return React
    if (specifier === 'react-dom') return ReactDOM
    return {}
  })
  return { factory, effects, portals, created }
}

// The pure rules, lifted out of the bundle so they run as written.
const rules = (() => {
  const start = SOURCE.indexOf('function stateOf(')
  const end = SOURCE.indexOf('function RecentSessions(')
  assert.ok(start > 0 && end > start, 'rules block not found')
  // The slice builds icons at load time, so it needs the element factory.
  const h = (type, props, ...children) => ({ type, props, children })
  return new Function('h', `${SOURCE.slice(start, end)}
    return { recentRows, stateOf, relTime, statusIndicator }`)(h)
})()

const NOW = Date.parse('2026-11-24T10:00:00Z')

// A stand-in for the host dictionary: units plus the "ago" suffix.
const zh = (key, values = {}) => (key === 'time.now' ? '刚刚'
  : key === 'time.ago' ? `${values.t}前`
    : key === 'time.minutes' ? `${values.n}分钟`
      : key === 'time.hours' ? `${values.n}小时`
        : `${values.n}天`)
const summary = (id, updatedAt, extra = {}) => ({ id, updatedAt, displayTitle: `s-${id}`, ...extra })
const list = (...rows) => ({ ids: rows.map((r) => r.id), byId: Object.fromEntries(rows.map((r) => [r.id, r])) })

// given: sessions across workspaces, out of order
const mixed = list(
  summary('a', NOW - 30 * 60000, { cwd: '/repo/alpha' }),
  summary('b', NOW - 2 * 60000, { cwd: '/repo/beta' }),
  summary('c', NOW - 90 * 60000, { cwd: '/repo/alpha' }),
  summary('d', NOW - 10 * 60000, { cwd: '/repo/gamma' }),
)
// then: newest first across workspaces
assert.deepEqual(rules.recentRows(mixed, [], 10, NOW, zh).map((r) => r.id), ['b', 'd', 'a', 'c'])
// and: the full path is kept for the hover card, not truncated for the row
assert.equal(rules.recentRows(mixed, [], 1, NOW, zh)[0].cwd, '/repo/beta')

// given: archived and blank sessions, then: neither surfaces
const noisy = list(summary('live', NOW - 1000), summary('old', NOW - 500), summary('blank', NOW - 200, { blank: true }))
assert.deepEqual(rules.recentRows(noisy, ['old'], 10, NOW, zh).map((r) => r.id), ['live'])

// given: a limit, then: it caps the list
assert.deepEqual(rules.recentRows(mixed, [], 2, NOW, zh).map((r) => r.id), ['b', 'd'])
// given: equal timestamps, then: a stable order
assert.deepEqual(rules.recentRows(list(summary('z', NOW), summary('y', NOW)), [], 5, NOW, zh).map((r) => r.id), ['y', 'z'])

// Times compose the way the host composes them: a unit plus a suffix, so the
// list reads exactly like the shipped rows.
assert.equal(rules.relTime(NOW, NOW, zh), '刚刚')
assert.equal(rules.relTime(NOW - 5 * 60000, NOW, zh), '5分钟前')
assert.equal(rules.relTime(NOW - 3 * 3600000, NOW, zh), '3小时前')
assert.equal(rules.relTime(NOW - 2 * 86400000, NOW, zh), '2天前')
const en = (key, values = {}) => (key === 'time.now' ? 'now'
  : key === 'time.ago' ? `${values.t} ago` : `${values.n}h`)
assert.equal(rules.relTime(NOW - 3 * 3600000, NOW, en), '3h ago')

// The status indicator follows the shipped priority: a pending interaction
// outranks a running turn, which outranks an unread completion, then idle.
assert.equal(rules.stateOf(undefined), 'idle')
assert.equal(rules.stateOf({}), 'idle')
assert.equal(rules.stateOf({ running: true }), 'ongoing')
assert.equal(rules.stateOf({ completionUnread: true }), 'done')
assert.equal(rules.stateOf({ completionUnread: true, completionFailed: true }), 'error')
assert.equal(rules.stateOf({ pendingInteraction: { kind: 'question' } }), 'warning')
assert.equal(rules.stateOf({ pendingInteraction: { kind: 'approval' }, completionUnread: true }), 'warning')
assert.equal(rules.stateOf({ running: true, pendingInteraction: { kind: 'plan-review' } }), 'warning')

// The spinner is the shipped ring (track + animated arc), not a filled disc.
assert.ok(/dsRecentSpinnerArc/.test(SOURCE) && /@keyframes dsRecentSpin/.test(SOURCE), 'running state spins')
assert.ok(/prefers-reduced-motion/.test(SOURCE), 'motion is reduced on request')

// The list renders where the host put it. Only the hover card is portalled, so
// the list's scroll box cannot clip it.
assert.ok(/createPortal/.test(SOURCE), 'the card escapes the scroll box')
assert.ok(!/hostNode/.test(SOURCE) || /mountSeat\(hostNode\)/.test(SOURCE), 'the list rides its own node')
assert.ok(/style\.textContent = CSS/.test(SOURCE), 'the stylesheet is installed on apply')

// A HOC layer receives only `owner` (wide) and `children`; every other value
// must come from the Client services the plugin injects.
{
  const { factory } = loadClient()
  for (const name of ['uiWorkspace', 'locale']) {
    assert.ok(factory.inject.includes(name), `injects ${name}`)
  }
}

// The list rides the overlay seat and portals into the sidebar node it owns.
{
  const { factory } = loadClient()
  const registered = []
  factory.apply({
    uiWorkspace: { openSession() {} },
    locale: {
      bind: () => (key) => key,
      getLocale: () => ({ active: 'zh-CN' }),
      register: () => () => {},
    },
    effect: (fn) => fn(),
    slots: {
      inject: (key, callback) => {
        assert.ok(key === 'shell.overlay' || key === 'settings.section', `unexpected slot ${key}`)
        callback()
      },
      register: (options, component) => registered.push({ options, component }),
    },
  })
  // The list seat and the plugin's own settings page.
  assert.equal(registered.length, 2)
  const seat = registered.find((entry) => entry.options.name === 'shell.overlay')
  const settings = registered.find((entry) => entry.options.name === 'settings.section')
  assert.ok(seat !== undefined && settings !== undefined, 'both slots registered')
  assert.equal(settings.options.id, 'recent-sessions')
  // given: a seat without the selector hooks, then: nothing renders and no throw
  assert.equal(seat.component({}), null)
  // given: the settings page, then: it renders the one preference row
  const page = settings.component({ text: (key) => key })
  assert.notEqual(page, null)
}

// Rows carry no action buttons: the row is the only action.
assert.ok(!/dsRecentActions/.test(SOURCE), 'no action strip')
assert.ok(!/archiveSession/.test(SOURCE), 'no archive action')

// Opening a row also brings its own tree row into view, on the frame after the
// session opens because the row mounts then.
assert.ok(/data-row-key="session:\$\{sessionId\}"/.test(SOURCE), 'finds the shipped row')
assert.ok(/owningWorkspaceId/.test(SOURCE), 'resolves the owning workspace by membership')
assert.ok(/scrollIntoView\(\{ block: 'nearest' \}\)/.test(SOURCE), 'scrolls it into view')
assert.ok(/new MutationObserver/.test(SOURCE), 'waits for the row instead of one frame')
assert.ok(/setTimeout\(\(\) => observer\.disconnect\(\), 4000\)/.test(SOURCE), 'bounded wait')
assert.ok(/state === 'idle' \? null : statusIndicator\(state\)/.test(SOURCE), 'idle draws no mark')

// The status record uses the shipped field names: `completionUnread` and
// `completionFailed` for the finished state, and `pendingInteraction.kind` for
// the pending kind. Reading `completed` or a bare string yields no green dot.
assert.ok(/completionUnread/.test(SOURCE), 'reads completionUnread')
assert.ok(/completionFailed/.test(SOURCE), 'reads completionFailed')
assert.ok(/pendingInteraction\?\.kind/.test(SOURCE), 'reads the pending kind')
assert.ok(!/status\?\.completed === true/.test(SOURCE), 'no invented field')

// No copy is hard-coded: the heading follows the active locale and the
// expander reuses the host's own keys.
// The English word survives only as the fallback arm of the locale switch.
assert.ok(!/CLOCK, 'Recent'/.test(SOURCE), 'the heading is not a literal in the markup')
assert.ok(!/Show less/.test(SOURCE), 'no literal collapse label')
assert.ok(!/\}\s*more`/.test(SOURCE), 'no literal expand label')
assert.ok(/sessions\.expand/.test(SOURCE) && /sessions\.collapse/.test(SOURCE), 'expander uses host keys')
// The heading and the settings copy come from the plugin's own registered
// namespace; a bundle's `locale/*.json` is only what Plugin Manager lists.
assert.ok(/locale\.register\('recent-sessions'/.test(SOURCE), 'registers its namespace')
assert.ok(/own\('section\.title'\)/.test(SOURCE), 'the heading resolves through it')
assert.ok(/settings\.revealTitle/.test(SOURCE) && /settings\.revealDesc/.test(SOURCE), 'settings copy exists')

// The section is capped at fifteen whatever the total, and the count names what
// expanding would add rather than every match.
assert.ok(/all\.slice\(0, EXPANDED\)/.test(SOURCE), 'expansion stops at the cap')
assert.ok(/Math\.min\(all\.length, EXPANDED\) - rows\.length/.test(SOURCE), 'the count is the delta')

// The fold state outlives a remount of the portalled seat, and the observer
// must not watch the whole document or it would re-parent on its own output.
assert.ok(/expandedStore/.test(SOURCE), 'fold state lives outside the component')
assert.ok(/useSyncExternalStore/.test(SOURCE), 'the component subscribes to it')
// Placement must not re-parent: moving a node React owns remounts its subtree.
assert.ok(!/seat\.firstElementChild !== hostNode/.test(SOURCE), 'position is not re-asserted')
assert.ok(/if \(hostNode\.parentElement !== seat\) seat\.insertBefore/.test(SOURCE), 'inserted once')
// The workspace header exposes its fold state, so a folded one opens first.
assert.ok(/data-row-key="workspace:\$\{workspaceId\}"/.test(SOURCE),
  'addresses that workspace header by id')
assert.ok(/getAttribute\('aria-expanded'\) === 'false' && !opened\.has\(workspaceId\)/.test(SOURCE),
  'only a folded header is opened, and only once')
assert.ok(/workspace\.sessionIds\.includes\(sessionId\)/.test(SOURCE),
  'membership decides the owner, not the folder name')

// A subagent Session belongs to its parent's work, not to a switch list.
assert.ok(/summary\.origin === 'subagent'\) continue/.test(SOURCE), 'subagent sessions are skipped')

// The reveal preference defaults to on, persists, and gates the jump.
assert.ok(/getItem\(REVEAL_KEY\) !== 'off'/.test(SOURCE), 'reveal defaults on')
assert.ok(/setItem\(REVEAL_KEY/.test(SOURCE), 'the choice persists')
assert.ok(/if \(reveal\) revealInTree/.test(SOURCE), 'the jump is gated by it')

console.log('recent-sessions client ok')
