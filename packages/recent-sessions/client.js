// Recent sessions at the top of the DeepSeek Harness sidebar: Web client half.
//
// A flat, cross-workspace list of the most recently updated sessions, so
// switching between several live sessions never means finding the workspace
// first.
//
// The sidebar's workspace list is a single slot occupied by the shipped browser
// and it exposes no "add a group" seat. This mounts its own node as the first
// child of that list's scroll container instead, found through the slot's
// `data-slot` attribute — the renderer's own contract for every slot — so no
// host class name is used and the shipped list is never replaced.
window.__ModuleLoader__.load({
  id: '@local/recent-sessions',
  factory(require) {
    const React = require('react')
    const ReactDOM = require('react-dom')
    const h = React.createElement
    const { useEffect, useMemo, useRef, useState } = React

    const COLLAPSED = 5
    /** The most this section ever shows: a longer list stops being a glance. */
    const EXPANDED = 15
    /** A card that opens on entry covers the very rows the pointer is aiming at. */
    const HOVER_DELAY_MS = 400
    /** The host's own words for the states the dot paints. */
    const STATUS_KEY = {
      ongoing: 'status.running',
      warning: 'status.waitingApproval',
      done: 'status.unread',
      error: 'status.failed',
      idle: 'status.idle',
    }
    /** The compact word a pending interaction puts in the trailing cell. */
    const TRAILING_KEY = {
      approval: 'status.compact.approval',
      'plan-review': 'status.compact.planReview',
      question: 'status.compact.answer',
    }

    const CSS = `
.dsRecentSeat{display:flex;flex-direction:column;min-width:0}
.dsRecentHead{display:flex;align-items:center;gap:6px;box-sizing:border-box;height:28px;
  padding:0 10px;color:var(--dsw-alias-label-tertiary);font-size:11px;font-weight:500;line-height:16px}
.dsRecentHead svg{flex:none}
.dsRecentSettings{padding:4px 20px 20px}
.dsRecentSettingRow{display:flex;align-items:center;justify-content:space-between;
  gap:16px;padding:12px 0}
.dsRecentSettingText{display:flex;flex-direction:column;gap:2px;min-width:0}
.dsRecentSettingTitle{font-size:13px;color:var(--dsw-alias-label-primary)}
.dsRecentSettingDesc{font-size:12px;color:var(--dsw-alias-label-tertiary)}
.dsRecentSwitch{flex:none;display:inline-flex;align-items:center;box-sizing:border-box;
  width:32px;height:18px;padding:2px;border:none;border-radius:999px;cursor:pointer;
  background:var(--dsw-alias-border-l2);transition:background .15s ease}
.dsRecentSwitch[data-on=true]{background:var(--dsw-alias-state-success-primary)}
.dsRecentSwitchKnob{width:14px;height:14px;border-radius:50%;background:#fff;
  transition:transform .15s ease}
.dsRecentSwitch[data-on=true] .dsRecentSwitchKnob{transform:translateX(14px)}
.dsRecentSwitch:focus-visible{outline:var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color);
  outline-offset:2px}
.dsRecentList{display:flex;flex-direction:column;gap:1px;margin-bottom:6px}
.dsRecentRow{display:flex;align-items:center;gap:7px;box-sizing:border-box;width:100%;
  min-height:32px;padding:0 8px;border:none;border-radius:var(--dsw-radius-md);
  background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:14px;
  line-height:20px;text-align:left;cursor:pointer}
.dsRecentRow:hover{background:var(--dsw-alias-interactive-bg-hover)}
.dsRecentRow:focus-visible{outline:var(--dsw-focus-ring-width) solid
  var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:-2px}
.dsRecentRow[data-current=true]{background:var(--dsw-alias-interactive-bg-hover)}
.dsRecentLead{flex:none;width:16px;height:20px;display:inline-flex;align-items:center;
  justify-content:center}
.dsRecentSpinner{flex:none;color:var(--dsw-alias-label-tertiary)}
.dsRecentSpinnerMotion{transform-origin:center;animation:dsRecentSpin 1.5s linear infinite}
.dsRecentSpinnerTrack,.dsRecentSpinnerArc{fill:none;stroke:currentColor;stroke-width:2;
  stroke-linecap:round}
.dsRecentSpinnerTrack{opacity:.25}
.dsRecentSpinnerArc{stroke-dasharray:12 150;animation:dsRecentDash 1.5s ease-in-out infinite}
@keyframes dsRecentSpin{to{transform:rotate(360deg)}}
@keyframes dsRecentDash{0%{stroke-dasharray:12 150;stroke-dashoffset:0}
  50%{stroke-dasharray:24 150;stroke-dashoffset:-6}
  100%{stroke-dasharray:12 150;stroke-dashoffset:0}}
@media (prefers-reduced-motion:reduce){
  .dsRecentSpinnerMotion,.dsRecentSpinnerArc{animation:none}
  .dsRecentSpinnerArc{stroke-dasharray:18 150;stroke-dashoffset:-3}}
.dsRecentDot{position:relative;display:inline-block;flex:none}
.dsRecentDot::after{content:'';position:absolute;inset:20%;border-radius:50%;background:currentColor}
.dsRecentDot[data-state=done]{color:var(--dsw-alias-state-success-primary)}
.dsRecentDot[data-state=warning]{color:var(--dsw-alias-state-warn-primary)}
.dsRecentDot[data-state=error]{color:var(--dsw-alias-state-error-primary)}
.dsRecentDot[data-state=idle]{color:var(--dsw-alias-state-idle-primary)}
.dsRecentTitle{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;
  white-space:nowrap;font-size:14px;line-height:20px;
  margin:0 12px 0 var(--dsh-sidebar-label-gap,6px)}
.dsRecentWhen{flex:none;font-size:10px;line-height:16px;
  color:var(--dsw-alias-label-tertiary);margin-inline-end:-1px;
  font-variant-numeric:tabular-nums}
.dsRecentMore{display:flex;align-items:center;box-sizing:border-box;height:26px;padding:0 10px;
  margin-bottom:6px;border:none;border-radius:var(--dsw-radius-md);background:transparent;
  color:var(--dsw-alias-label-tertiary);font:inherit;font-size:12px;text-align:left;cursor:pointer}
.dsRecentMore:hover{background:var(--dsw-alias-interactive-bg-hover)}
.dsRecentCard{position:fixed;z-index:100;box-sizing:border-box;display:flex;
  flex-direction:column;gap:8px;width:244px;padding:12px 16px;pointer-events:none;
  border-radius:var(--dsw-radius-lg);background:var(--dsw-alias-hovercard-bg);
  box-shadow:var(--dsw-shadow-lv3)}
.dsRecentCardTitle{color:var(--dsw-alias-hovercard-label-primary);font-size:14px;
  line-height:20px;overflow-wrap:break-word}
.dsRecentCardPath{color:var(--dsw-alias-hovercard-label-secondary);font-size:12px;
  line-height:16px;word-break:break-all}
.dsRecentCardTime{color:var(--dsw-alias-hovercard-label-secondary);font-size:12px;
  line-height:16px}
.dsRecentCardStatus{display:flex;align-items:center;gap:8px;font-size:12px;
  line-height:20px;color:var(--dsw-alias-hovercard-label-tertiary)}
`

    const CLOCK = h('svg', { width: 11, height: 11, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true },
      h('circle', { cx: 8, cy: 8, r: 6, stroke: 'currentColor', strokeWidth: 1.4 }),
      h('path', { d: 'M8 4.6V8l2.3 1.5', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round' }))

    /**
     * A relative time in the host's own words: it composes a unit
     * (`time.hours` -> "3小时") with a suffix (`time.ago` -> "{t}前"), which is
     * what makes this list read exactly like the shipped rows.
     */
    /**
     * The shipped priority and vocabulary: a pending interaction (approval,
     * plan review, or a question) is amber, a running turn or subagent spins,
     * a finished-but-unread turn is green (red when it failed), otherwise idle.
     */
    function stateOf(status) {
      if (status?.pendingInteraction !== undefined) return 'warning'
      if (status?.running === true) return 'ongoing'
      if (status?.completionUnread === true) return status?.completionFailed === true ? 'error' : 'done'
      return 'idle'
    }

    /**
     * Pin the loader's CSS animations to document time zero, as the shipped
     * StateDot does: an animation restarts whenever its element moves, so
     * without this every visible spinner rotates out of phase.
     */
    function pinSpinner(element) {
      if (element === null || element === undefined) return
      const pin = () => {
        for (const animation of element.getAnimations?.({ subtree: true }) ?? []) animation.startTime = 0
      }
      pin()
      element.addEventListener('animationstart', pin)
    }

    /**
     * The shipped status indicator: a 24-viewBox spinner at 14px while running,
     * a 10px disc otherwise (a 6px painted core over a 10px layout slot).
     */
    function statusIndicator(state) {
      const edge = state === 'ongoing' ? 14 : 10
      if (state === 'ongoing') {
        return h('svg', {
          ref: pinSpinner,
          className: 'dsRecentSpinner',
          'data-state': 'ongoing',
          width: edge,
          height: edge,
          viewBox: '0 0 24 24',
          'aria-hidden': true,
        },
        h('g', { className: 'dsRecentSpinnerMotion' },
          h('circle', { className: 'dsRecentSpinnerTrack', cx: 12, cy: 12, r: 9.5 }),
          h('circle', { className: 'dsRecentSpinnerArc', cx: 12, cy: 12, r: 9.5 })))
      }
      return h('span', {
        className: 'dsRecentDot',
        'data-state': state,
        style: { width: edge, height: edge },
        'aria-hidden': true,
      })
    }

    /**
     * Bring the session's own row in the shipped tree into view, so opening it
     * from here also lands the sidebar on where it lives.
     */
    /**
     * Bring the session's own row into view. A folded workspace renders none of
     * its rows, so open that header first and look again once the tree settled.
     */
    /**
     * The Workspace that owns a Session, read the way the shipped
     * `owningGroupKey` reads it. Returns undefined when no Workspace claims it.
     */
    function owningWorkspaceId(workspaces, sessionId) {
      for (const workspace of workspaces.items ?? []) {
        if (workspace.sessionIds.includes(sessionId)) return workspace.workspaceId
      }
      return undefined
    }

    /**
     * Open the workspace that owns this Session when it is folded, then bring
     * its row into view. The group key is the workspace id, so this addresses
     * the exact header rather than one that happens to share a folder name.
     */
    function revealInTree(sessionId, workspaces) {
      const findRow = () => document.querySelector(`[data-row-key="session:${sessionId}"]`)
      const show = (row) => row.scrollIntoView({ block: 'nearest' })

      // The owner header may not be mounted yet either: the sidebar can still be
      // rendering when the click is handled, so wait for it instead of assuming a
      // single frame is enough.
      const opened = new Set()
      const attempt = () => {
        const row = findRow()
        if (row !== null) {
          show(row)
          return true
        }
        const workspaceId = owningWorkspaceId(workspaces, sessionId)
        if (workspaceId === undefined) return true
        const header = document.querySelector(`[data-row-key="workspace:${workspaceId}"]`)
        if (header === null) return false
        // A folded header renders none of its rows, so open it once and let the
        // observer below catch the rows that appear afterwards.
        if (header.getAttribute('aria-expanded') === 'false' && !opened.has(workspaceId)) {
          opened.add(workspaceId)
          header.click()
        }
        return false
      }

      if (attempt()) return
      const observer = new MutationObserver(() => {
        if (attempt()) observer.disconnect()
      })
      observer.observe(document.documentElement, { childList: true, subtree: true })
      // Give up rather than watch forever when the host never renders that row.
      setTimeout(() => observer.disconnect(), 4000)
    }

    function relTime(updatedAt, now, t) {
      const minutes = Math.floor(Math.max(0, now - updatedAt) / 60000)
      if (minutes < 1) return t('time.now')
      const [unit, n] = minutes < 60
        ? ['minutes', minutes]
        : minutes < 1440
          ? ['hours', Math.floor(minutes / 60)]
          : ['days', Math.floor(minutes / 1440)]
      return t('time.ago', { t: t(`time.${unit}`, { n }) })
    }

    const baseName = (path) => path.split('/').filter(Boolean).pop() ?? path

    /**
     * The rows to show, newest first across every workspace. Pure, so the
     * ordering and filtering rules are checked without a page.
     */
    function recentRows(list, archivedIds, limit, now, t) {
      const archived = new Set(archivedIds)
      const rows = []
      for (const id of list.ids) {
        const summary = list.byId[id]
        // Subagent Sessions are a parent's working detail, not something to
        // switch to: the shipped tree leaves them out too.
        if (summary === undefined || archived.has(id) || summary.blank === true) continue
        if (summary.origin === 'subagent') continue
        rows.push({
          id,
          title: summary.displayTitle ?? summary.title ?? id,
          updatedAt: summary.updatedAt,
          // The row shows the basename; the hover card shows the full path.
          cwd: summary.cwd === undefined || summary.cwd === '' ? undefined : summary.cwd,
          where: summary.cwd === undefined || summary.cwd === '' ? undefined : baseName(summary.cwd),
        })
      }
      rows.sort((left, right) => (left.updatedAt === right.updatedAt
        ? (left.id < right.id ? -1 : 1)
        : right.updatedAt - left.updatedAt))
      return rows.slice(0, limit).map((row) => ({ ...row, when: relTime(row.updatedAt, now, t) }))
    }

    /**
     * The fold state lives here, not in the portalled component: a re-parent or
     * any remount of the seat would otherwise collapse the list again.
     */
    const expandedStore = { value: false, listeners: new Set() }

    function useExpanded() {
      return React.useSyncExternalStore(
        (listener) => {
          expandedStore.listeners.add(listener)
          return () => expandedStore.listeners.delete(listener)
        },
        () => expandedStore.value,
      )
    }

    function toggleExpanded() {
      expandedStore.value = !expandedStore.value
      for (const listener of expandedStore.listeners) listener()
    }

    /**
     * Whether opening a row also reveals it in the tree. Some profiles grow too
     * many workspaces for that to be welcome, so the choice persists per page.
     */
    const REVEAL_KEY = 'recent-sessions.reveal'
    const revealStore = {
      value: (() => {
        try {
          return localStorage.getItem(REVEAL_KEY) !== 'off'
        } catch {
          return true
        }
      })(),
      listeners: new Set(),
    }

    function useReveal() {
      return React.useSyncExternalStore(
        (listener) => {
          revealStore.listeners.add(listener)
          return () => revealStore.listeners.delete(listener)
        },
        () => revealStore.value,
      )
    }

    function toggleReveal() {
      revealStore.value = !revealStore.value
      try {
        localStorage.setItem(REVEAL_KEY, revealStore.value ? 'on' : 'off')
      } catch {}
      for (const listener of revealStore.listeners) listener()
    }

    /** The plugin's settings page: one preference, applied to every row. */
    function SettingsSection({ text: sectionText }) {
      const reveal = useReveal()
      return h('div', { className: 'dsRecentSettings' },
        h('div', { className: 'dsRecentSettingRow' },
          h('div', { className: 'dsRecentSettingText' },
            h('div', { className: 'dsRecentSettingTitle' }, sectionText('settings.revealTitle')),
            h('div', { className: 'dsRecentSettingDesc' }, sectionText('settings.revealDesc'))),
          h('button', {
            type: 'button',
            className: 'dsRecentSwitch',
            'data-on': reveal,
            role: 'switch',
            'aria-checked': reveal,
            'aria-label': sectionText('settings.revealTitle'),
            onClick: toggleReveal,
          }, h('span', { className: 'dsRecentSwitchKnob' }))))
    }

    function RecentSessions({ useSessions, useSessionStatus, useWorkspaces, openSession, currentId, t, title }) {
      const expanded = useExpanded()
      const reveal = useReveal()
      const [now, setNow] = useState(() => Date.now())
      const list = useSessions((snapshot) => snapshot)
      const archivedIds = useWorkspaces((snapshot) => snapshot.archivedSessionIds)
      const workspaces = useWorkspaces((snapshot) => snapshot)
      const statuses = useSessionStatus((snapshot) => snapshot)
      const [card, setCard] = useState(null)
      const hoverTimer = useRef(0)
      useEffect(() => () => clearTimeout(hoverTimer.current), [])

      // Labels age while the sidebar stays open; a minute is the resolution the
      // compact form needs and costs one re-render.
      useEffect(() => {
        const timer = setInterval(() => setNow(Date.now()), 60000)
        return () => clearInterval(timer)
      }, [])

      const all = useMemo(
        () => recentRows(list, archivedIds ?? [], Number.POSITIVE_INFINITY, now, t),
        [list, archivedIds, now, t],
      )
      const rows = expanded ? all.slice(0, EXPANDED) : all.slice(0, COLLAPSED)
      if (rows.length === 0) return null
      // The count names what expanding would add, not the whole matching set.
      const hidden = Math.min(all.length, EXPANDED) - rows.length

      const openCard = (row, state, element) => {
        clearTimeout(hoverTimer.current)
        hoverTimer.current = setTimeout(() => {
          const rect = element.getBoundingClientRect()
          setCard({
            title: row.title,
            cwd: row.cwd,
            when: row.when,
            state,
            left: Math.min(rect.right + 8, globalThis.innerWidth - 260),
            top: Math.max(8, rect.top),
          })
        }, HOVER_DELAY_MS)
      }
      const closeCard = () => {
        clearTimeout(hoverTimer.current)
        setCard(null)
      }

      return h('div', { className: 'dsRecentSeat' },
        h('div', { className: 'dsRecentHead' }, CLOCK, title),
        h('div', { className: 'dsRecentList', role: 'list' },
          rows.map((row) => {
            const status = statuses?.get?.(row.id)
            const state = stateOf(status)
            const kind = status?.pendingInteraction?.kind
            const trailing = kind === undefined ? undefined : t(TRAILING_KEY[kind])
            return h('button', {
              key: row.id,
              type: 'button',
              role: 'listitem',
              className: 'dsRecentRow',
              'data-recent-session': row.id,
              'data-current': row.id === currentId,
              onClick: () => {
                openSession(row.id)
                if (reveal) revealInTree(row.id, workspaces)
              },
              onMouseEnter: (event) => openCard(row, state, event.currentTarget),
              onMouseLeave: closeCard,
              onFocus: (event) => openCard(row, state, event.currentTarget),
              onBlur: closeCard,
            },
            h('span', { className: 'dsRecentLead' }, state === 'idle' ? null : statusIndicator(state)),
            h('span', { className: 'dsRecentTitle' }, row.title),
            h('span', {
              className: 'dsRecentWhen',
              'aria-hidden': trailing === undefined ? undefined : true,
            }, trailing ?? row.when))
          }),
          hidden > 0 || expanded
            ? h('button', {
              type: 'button',
              className: 'dsRecentMore',
              onClick: toggleExpanded,
            }, expanded ? t('sessions.collapse') : t('sessions.expand', { n: hidden }))
            : null),
        card === null ? null : ReactDOM.createPortal(
          h('div', {
            className: 'dsRecentCard',
            role: 'tooltip',
            style: { left: card.left, top: card.top },
          },
          h('div', { className: 'dsRecentCardTitle' }, card.title),
          card.cwd === undefined ? null : h('div', { className: 'dsRecentCardPath' }, card.cwd),
          h('div', { className: 'dsRecentCardTime' }, card.when),
          h('div', { className: 'dsRecentCardStatus' },
            statusIndicator(card.state),
            h('span', null, t(STATUS_KEY[card.state])))),
          document.body))
    }

    /**
     * The scroll container the shipped workspace list renders inside. Its slot
     * element is the renderer's own marker; the scroll box is found from the
     * list itself so a future host does not need a new class name here.
     */
    function workspaceListBox(anchor) {
      const tree = anchor.querySelector('[role="tree"]')
      const area = tree?.closest?.('[data-sidebar-list-area]')
      if (area instanceof Element && anchor.contains(area)) return area
      for (let node = tree ?? anchor.firstElementChild; node !== null && node !== anchor; node = node.parentElement) {
        const { overflowY } = getComputedStyle(node)
        if (overflowY === 'auto' || overflowY === 'scroll') return node
      }
      return anchor
    }

    /** Keep the mount node as the first child of the workspace list. */
    function mountSeat(hostNode) {
      let frame = 0
      const place = () => {
        frame = 0
        const anchor = document.querySelector('[data-slot="sidebar.workspaces"]')
        if (!(anchor instanceof Element)) {
          hostNode.remove()
          return
        }
        const seat = workspaceListBox(anchor)
        // Insert once and never re-parent: moving a node whose subtree React owns
        // remounts it, and a remount would discard the section's fold state.
        if (hostNode.parentElement !== seat) seat.insertBefore(hostNode, seat.firstChild)
        // Search replaces the rows; the section steps aside for the results.
        const input = anchor.querySelector('input[type="text"]')
        const searching = input instanceof HTMLInputElement && input.value.trim() !== ''
        const next = searching ? 'true' : 'false'
        if (hostNode.dataset.searching !== next) hostNode.dataset.searching = next
      }
      const schedule = () => {
        if (frame !== 0) return
        frame = requestAnimationFrame(place)
      }
      place()
      // Watch only the list's own children. Watching the whole document would
      // fire on every row this section renders, and each pass re-parented the
      // node, remounting the portalled tree and discarding its expanded state.
      const observer = new MutationObserver(schedule)
      observer.observe(document.documentElement, { childList: true, subtree: true })
      const resize = new ResizeObserver(schedule)
      resize.observe(document.documentElement)
      return () => {
        observer.disconnect()
        resize.disconnect()
        if (frame !== 0) cancelAnimationFrame(frame)
        hostNode.remove()
      }
    }

    return {
      inject: ['slots', 'uiWorkspace', 'locale'],
      apply(ctx) {
        // The host's own `workspace` namespace supplies the time words.
        const t = ctx.locale.bind('workspace')
        // The heading is the one word the host has no key for. It resolves from
        // the active locale directly: registering a namespace throws when a
        // reload happens while the previous generation still owns it.
        // The plugin's own words: the section heading and its settings page.
        const TEXT = {
          zh: {
            'section.title': '最近',
            'settings.revealTitle': '跳转到会话位置',
            'settings.revealDesc': '点击最近会话时，在工作区列表里滚动到该会话并展开它所在的目录。',
          },
          en: {
            'section.title': 'Recent',
            'settings.revealTitle': 'Jump to the session',
            'settings.revealDesc': 'When opening a recent session, scroll the workspace list to it and expand its folder.',
          },
        }
        // One effect owns both locales, so a teardown removes both and a reload
        // cannot leave one behind holding the namespace.
        ctx.effect(() => {
          const disposeZh = ctx.locale.register('recent-sessions', 'zh', TEXT.zh)
          const disposeEn = ctx.locale.register('recent-sessions', 'en', TEXT.en)
          return () => {
            disposeEn()
            disposeZh()
          }
        })
        const own = ctx.locale.bind('recent-sessions')
        const heading = () => own('section.title')
        const sectionText = (key) => own(key)

        const style = document.createElement('style')
        style.dataset.plugin = '@local/recent-sessions'
        style.textContent = CSS
        document.head.append(style)
        ctx.effect(() => () => style.remove())

        // The portal target lives with the plugin, so a reload never orphans it.
        const hostNode = document.createElement('div')
        hostNode.dataset.recentSessionsSeat = ''
        ctx.effect(() => mountSeat(hostNode))

        // The shipped definition of "the session you are looking at".
        const openSession = (sessionId) => ctx.uiWorkspace.openSession(sessionId)

        function Seat(props) {
          const { useSessions, useSessionStatus, useWorkspaces, usePanelInfo } = props
          if (typeof useSessions !== 'function' || typeof useWorkspaces !== 'function') return null
          const panelActive = usePanelInfo((info) => info.activePanelId !== null)
          const currentId = useSessions((snapshot) => (panelActive
            ? undefined
            : Object.values(snapshot.byId).find((row) => (row.retainedBy?.mainView ?? 0) > 0)?.id))
          return ReactDOM.createPortal(
            h(RecentSessions, {
              useSessions, useSessionStatus, useWorkspaces, openSession, currentId, t, title: heading(),
            }),
            hostNode)
        }

        // Rendered from the always-present overlay seat; the component itself
        // portals into the sidebar node mounted above.
        ctx.slots.inject('shell.overlay', () => ctx.slots.register({
          name: 'shell.overlay',
          id: 'recent-sessions',
          order: 100,
        }, Seat))

        // The plugin's own settings page, beside the other feature plugins'.
        ctx.slots.inject('settings.section', () => ctx.slots.register({
          name: 'settings.section',
          id: 'recent-sessions',
          order: 50,
          label: () => heading(),
        }, (props) => h(SettingsSection, { ...props, text: sectionText })))
      },
    }
  },
})
