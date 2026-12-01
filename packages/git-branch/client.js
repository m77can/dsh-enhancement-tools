// Git branch switcher for DeepSeek Harness: Web client half.
//
// One control in the composer dock strip, under the session's composer: it
// shows the workspace's current branch and opens a picker to switch it. The
// branch data comes from the Host half's `/git-branch` command.
//
// Every colour, radius, and spacing here comes from the host's `--dsw-*`
// tokens and matches the host's own menu, so the picker reads as native UI.
window.__ModuleLoader__.load({
  id: '@local/git-branch',
  factory(require) {
    const React = require('react')
    const ReactDOM = require('react-dom')
    const h = React.createElement
    const { useState, useEffect, useRef, useCallback } = React

    const BRANCH_ICON = h('svg', { width: 12, height: 12, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true, style: { display: 'block' } },
      h('circle', { cx: 4, cy: 3.5, r: 1.5, stroke: 'currentColor' }),
      h('circle', { cx: 4, cy: 12.5, r: 1.5, stroke: 'currentColor' }),
      h('circle', { cx: 12, cy: 5.5, r: 1.5, stroke: 'currentColor' }),
      h('path', { d: 'M4 5v6M12 7v.5a3 3 0 0 1-3 3H4', stroke: 'currentColor' }))
    // The host's own dropdown caret: a thin stroke chevron, not a text glyph.
    const CARET_ICON = h('svg', {
      width: 10, height: 10, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true,
      style: { display: 'block', flex: 'none', color: 'var(--dsw-alias-label-tertiary)', marginTop: -1 },
    }, h('path', {
      d: 'M4 6.5 8 10.5 12 6.5', stroke: 'currentColor', strokeWidth: 1.4,
      strokeLinecap: 'round', strokeLinejoin: 'round',
    }))
    const CHECK_ICON = h('svg', { width: 12, height: 12, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true, style: { display: 'block', color: 'var(--dsw-alias-label-primary)' } },
      h('path', { d: 'M3 8.5 6.5 12 13 4.5', stroke: 'currentColor', strokeWidth: 1.5 }))

    // The host's own menu surface: same radius, background, and elevation as
    // its context menus, so the picker is indistinguishable from native UI.
    const menuStyle = {
      position: 'fixed', zIndex: 70, boxSizing: 'border-box', display: 'flex',
      flexDirection: 'column', width: 280, maxHeight: 360, padding: 4,
      borderRadius: 'var(--dsw-radius-lg)',
      background: 'var(--dsw-specific-menu)',
      backdropFilter: 'var(--dsw-menu-backdrop-filter)',
      boxShadow: 'var(--dsw-elevation-panel)',
      border: '0.5px solid var(--dsw-alias-border-l2)',
      color: 'var(--dsw-alias-label-primary)',
      font: 'var(--dsw-font-xs-13)',
    }
    // Matches the host's settings text field.
    const inputStyle = {
      width: '100%', boxSizing: 'border-box', height: 34, padding: '0 12px',
      border: '0.5px solid var(--dsw-alias-border-l4)',
      borderRadius: 'var(--dsw-radius-md)',
      background: 'var(--dsw-alias-bg-layer-3)',
      font: 'inherit', fontSize: 13, lineHeight: 1.5,
      color: 'var(--dsw-alias-label-primary)', outline: 'none',
    }
    // Matches the host's menu item.
    const rowStyle = {
      display: 'flex', alignItems: 'center', gap: 8, width: '100%', boxSizing: 'border-box',
      padding: '4px 7px', border: 'none', borderRadius: 'var(--dsw-radius-md)',
      background: 'transparent', color: 'var(--dsw-alias-label-primary)',
      font: 'inherit', fontSize: 13, textAlign: 'left', cursor: 'pointer',
    }
    const groupStyle = {
      padding: '4px 7px 2px', color: 'var(--dsw-alias-label-tertiary)',
      fontSize: 11, lineHeight: '16px', fontWeight: 500,
    }
    const nameStyle = { flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }
    const errorStyle = {
      margin: '4px 0 0', padding: '4px 7px', fontSize: 12, lineHeight: '18px',
      color: 'var(--dsw-alias-state-error-primary)', whiteSpace: 'pre-wrap', wordBreak: 'break-word',
      maxHeight: 64, overflow: 'auto',
    }
    const footerStyle = {
      marginTop: 4, paddingTop: 4, borderTop: '0.5px solid var(--dsw-alias-border-l1)',
    }
    // Host button: md height, primary fill, foreground label.
    const buttonBase = {
      display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 4,
      height: 36, padding: '0 14px', border: 'none', borderRadius: 'var(--dsw-radius-md)',
      font: 'inherit', fontSize: 14, lineHeight: '22px', cursor: 'pointer',
    }
    const primaryStyle = {
      ...buttonBase, height: 28, padding: '0 10px', fontSize: 12, lineHeight: '18px',
      borderRadius: 'var(--dsw-radius-sm)',
      background: 'var(--dsw-alias-button-primary-fill)',
      color: 'var(--dsw-alias-label-primary-foreground)',
    }

    // Reads only when the page becomes visible, so a hidden window does not
    // spend command executions.
    function onVisible(refresh) {
      if (!document.hidden) refresh()
    }

    // The Host owns the git operations behind the `/git-branch` command; the
    // picker runs that command, so there is one write path, not two.
    async function runCommand(commands, sessionId, args) {
      const line = args === '' ? '/git-branch' : `/git-branch ${args}`
      // Every Remote call resolves a `{ ok, value }` result; `execute(agentId,
      // line, attachments)` resolves an undefined `value` for an unknown or
      // malformed line, and the handler outcome sits on `value.result`.
      const response = await commands.execute(sessionId, line, [])
      if (!response.ok) throw new Error(`command failed: ${response.error.message}`)
      if (response.value === undefined) throw new Error('git-branch: the command is not registered')
      const outcome = response.value.result
      if (outcome.kind !== 'success') throw new Error(outcome.text)
      return JSON.parse(outcome.text)
    }

    // `git switch` rewrites `.git/HEAD`, and the Host can watch a path for this
    // session, so the dock follows a branch change made in a terminal without
    // polling (each read is a logged command execution, so polling is costly).
    // The path is resolved by the Host against this session's workspace root.
    const GIT_HEAD = '.git/HEAD'

    function useBranchWatch(remote, sessionId, onChange) {
      // The callback changes identity with the session only; the effect must not
      // reopen the stream because a parent re-rendered.
      const onChangeRef = useRef(onChange)
      onChangeRef.current = onChange
      useEffect(() => {
        // The watch namespace is optional: a profile without it keeps the
        // focus-driven refresh and simply never hears about outside switches.
        if (remote?.workspaceFiles?.changes === undefined || remote.$stream === undefined) return undefined
        let live = true
        let stream
        try {
          stream = remote.$stream({
          name: `git-branch: ${GIT_HEAD}`,
          open: (signal) => remote.workspaceFiles.changes(sessionId, GIT_HEAD, signal),
          ended: () => new Error('git-branch: the branch watch ended'),
          })
        } catch {
          return undefined
        }
        ;(async () => {
          try {
            for await (const item of stream) {
              if (item.value.kind === 'ready') { item.accept(); continue }
              if (live) onChangeRef.current()
            }
          } catch {
            // A path outside git has nothing to watch; the focus refresh covers it.
          }
        })()
        return () => {
          live = false
          stream.dispose()
        }
      }, [remote, sessionId])
    }

    function BranchControl({ sessionId, commands, remoteApi, t }) {
      const [status, setStatus] = useState(undefined)
      const [open, setOpen] = useState(false)
      const [anchor, setAnchor] = useState(null)
      const [query, setQuery] = useState('')
      const [mode, setMode] = useState('list')
      const [name, setName] = useState('')
      const [error, setError] = useState(null)
      const [active, setActive] = useState(0)
      const buttonRef = useRef(null)
      const inputRef = useRef(null)

      // The Remote namespaces are not guaranteed to keep identity across
      // renders, so the reader lives in a ref: effects key on `sessionId` only
      // and never tear down and rebuild on a fresh `commands` object.
      const commandsRef = useRef(commands)
      commandsRef.current = commands

      const load = useCallback(async () => {
        const next = await runCommand(commandsRef.current, sessionId, '')
        setStatus(next?.status ?? null)
        return next
      }, [sessionId])


      // The branch can move outside this picker (a terminal, the agent), and
      // nothing in the Client observes git. Re-read on mount, when the window
      // regains focus, and on visibility changes. Each read is a command
      // execution, which appends to the session log, so there is no poll.
      useEffect(() => {
        load().catch((err) => setError(String(err?.message ?? err)))
        const refresh = () => { load().catch(() => {}) }
        const onFocus = () => onVisible(refresh)
        globalThis.addEventListener('focus', onFocus)
        document.addEventListener('visibilitychange', onFocus)
        return () => {
          globalThis.removeEventListener('focus', onFocus)
          document.removeEventListener('visibilitychange', onFocus)
        }
      }, [load])

      function place() {
        const rect = buttonRef.current?.getBoundingClientRect()
        if (!rect) return
        setAnchor({ left: Math.max(8, rect.left), bottom: globalThis.innerHeight - rect.top + 6 })
      }

      function toggle() {
        if (open) { setOpen(false); return }
        place()
        setQuery('')
        setMode('list')
        setName('')
        setError(null)
        setActive(0)
        setOpen(true)
        load().catch((err) => setError(String(err?.message ?? err)))
      }

      useEffect(() => {
        if (!open) return
        inputRef.current?.focus()
      }, [open, mode])

      useEffect(() => {
        if (!open) return undefined
        const onDown = (event) => {
          if (document.querySelector('[data-git-branch-popup]')?.contains(event.target)) return
          if (buttonRef.current?.contains(event.target)) return
          setOpen(false)
        }
        const onKey = (event) => { if (event.key === 'Escape') setOpen(false) }
        const onResize = () => place()
        globalThis.addEventListener('mousedown', onDown)
        globalThis.addEventListener('keydown', onKey)
        globalThis.addEventListener('resize', onResize)
        return () => {
          globalThis.removeEventListener('mousedown', onDown)
          globalThis.removeEventListener('keydown', onKey)
          globalThis.removeEventListener('resize', onResize)
        }
      }, [open])

      const current = status?.current
      const q = query.trim().toLowerCase()
      const matches = (branch) => q === '' || branch.toLowerCase().includes(q)
      const listed = status?.local ?? []
      const local = listed.includes(current) || current === undefined ? listed : [current, ...listed]
      const localShown = local.filter(matches)
      const remote = (status?.remote ?? []).filter(matches)
      const options = [...localShown, ...remote]

      async function settle(args) {
        setError(null)
        try {
          const next = await runCommand(commands, sessionId, args)
          setStatus(next?.status ?? null)
          setOpen(false)
        } catch (err) {
          setError(String(err?.message ?? err))
        }
      }

      const pick = (branch) => settle(branch)
      const create = () => {
        const branch = name.trim()
        if (branch !== '') settle(`create ${branch}`)
      }

      function onListKey(event) {
        if (event.key === 'Enter' && options[active] !== undefined) { event.preventDefault(); pick(options[active]) }
        if (event.key === 'ArrowDown') { event.preventDefault(); setActive((i) => Math.min(i + 1, options.length - 1)) }
        if (event.key === 'ArrowUp') { event.preventDefault(); setActive((i) => Math.max(i - 1, 0)) }
      }

      function branchRow(branch, index) {
        const isCurrent = branch === current
        return h('button', {
          key: branch,
          type: 'button',
          role: 'menuitemradio',
          'aria-checked': isCurrent,
          title: branch,
          style: { ...rowStyle, background: index === active ? 'var(--dsw-alias-interactive-bg-hover)' : 'transparent' },
          onMouseEnter: () => setActive(index),
          onClick: () => pick(branch),
        },
        isCurrent ? h('span', { style: { display: 'inline-flex', flex: 'none', width: 12 } }, CHECK_ICON) : h('span', { style: { width: 12, flex: 'none' } }),
        h('span', { style: nameStyle }, branch))
      }

      let body
      if (mode === 'create') {
        body = h('div', { style: { display: 'flex', flexDirection: 'column', gap: 8, padding: '4px 7px 6px' } },
          h('div', { style: { color: 'var(--dsw-alias-label-secondary)', fontSize: 12, lineHeight: '18px' } },
            t('createFrom', { branch: current ?? 'HEAD' })),
          h('input', {
            ref: inputRef, style: inputStyle, value: name, placeholder: t('branchName'), 'aria-label': t('branchName'),
            onChange: (event) => setName(event.currentTarget.value),
            onKeyDown: (event) => { if (event.key === 'Enter') create() },
          }),
          error === null ? null : h('div', { style: errorStyle }, error),
          h('div', { style: { display: 'flex', justifyContent: 'flex-end', gap: 8 } },
            h('button', {
              type: 'button',
              style: { ...buttonBase, height: 28, padding: '0 10px', fontSize: 12, lineHeight: '18px', borderRadius: 'var(--dsw-radius-sm)' },
              onClick: () => setOpen(false),
            }, t('cancel')),
            h('button', { type: 'button', style: primaryStyle, onClick: create }, t('confirm'))))
      } else {
        let index = 0
        const rows = []
        if (localShown.length > 0) {
          rows.push(h('div', { key: 'local-head', style: groupStyle }, t('local')))
          rows.push(...localShown.map((branch) => branchRow(branch, index++)))
        }
        if (remote.length > 0) {
          rows.push(h('div', { key: 'remote-head', style: groupStyle }, t('remote')))
          rows.push(...remote.map((branch) => branchRow(branch, index++)))
        }
        if (rows.length === 0) {
          // An empty local list with a known current branch is a host-side
          // answer, not a filter miss; show it so the cause is visible.
          const detail = status === null ? t('notRepo')
            : localShown.length === 0 && q === '' ? t('noLocal', { branch: current ?? 'HEAD' })
            : t('noMatches')
          rows.push(h('div', { key: 'empty', style: groupStyle }, detail))
        }
        body = [
          h('div', { key: 'search', style: { padding: '2px 4px 6px' } },
            h('input', {
              ref: inputRef, style: inputStyle, value: query, placeholder: t('search'),
              'aria-label': t('search'),
              onChange: (event) => { setQuery(event.currentTarget.value); setActive(0) },
              onKeyDown: onListKey,
            })),
          h('div', { key: 'list', role: 'menu', style: { overflowY: 'auto', minHeight: 0 } }, rows),
          error === null ? null : h('div', { key: 'error', style: errorStyle }, error),
          h('div', { key: 'footer', style: footerStyle },
            h('button', {
              type: 'button', style: rowStyle,
              onClick: () => { setMode('create'); setName(''); setError(null) },
            }, h('span', { 'aria-hidden': true, style: { flex: 'none', width: 12 } }, '+'), h('span', { style: nameStyle }, t('create')))),
        ]
      }

      const popup = open && anchor !== null
        ? ReactDOM.createPortal(
          h('div', {
            'data-git-branch-popup': true,
            role: 'dialog',
            'aria-label': 'Git branch',
            style: { ...menuStyle, left: anchor.left, bottom: anchor.bottom },
          }, body),
          document.body)
        : null

      // A directory without git has nothing to switch and a pending read has
      // nothing to show yet, so the control does not exist in either case.
      if (status === undefined || status === null) return null
      // The dock strip's own metric: 12px, tertiary label, 22px line box, so
      // it lines up with Ponytail and the composer's built-in pills.
      return h(React.Fragment, null,
        h('button', {
          ref: buttonRef,
          type: 'button',
          'data-git-branch': current,
          title: t('pill', { branch: current }),
          'aria-label': t('pillAction', { branch: current }),
          'aria-haspopup': 'dialog',
          'aria-expanded': open,
          onClick: toggle,
          style: {
            display: 'inline-flex', alignItems: 'center', gap: 3, height: 22, padding: '0 4px',
            border: 0, borderRadius: 'var(--dsw-radius-sm)',
            background: open ? 'var(--dsw-alias-interactive-bg-hover)' : 'transparent',
            color: 'var(--dsw-alias-label-tertiary)', cursor: 'pointer', font: 'inherit',
            fontSize: 12, lineHeight: '22px', whiteSpace: 'nowrap', maxWidth: 220,
          },
        },
        h('span', { style: { display: 'inline-flex', flex: 'none' } }, BRANCH_ICON),
        h('span', { style: { overflow: 'hidden', textOverflow: 'ellipsis', flex: '0 1 auto' } }, current),
        CARET_ICON),
        popup)
    }

    return {
      inject: ['slots', 'remote', 'remote.commands', 'locale'],
      apply(ctx) {
        const commands = ctx.remote.commands
        const remote = ctx.remote
        // The plugin's own namespace carries these domain words (branch, local,
        // remote) that the host has no key for. A bundle's `locale/*.json` is
        // only what Plugin Manager reads for its listing, so the runtime
        // dictionary is registered here, once per generation.
        const PICKER = {
          zh: {
            "picker.search": "搜索分支...",
            "picker.local": "本地",
            "picker.remote": "远程",
            "picker.create": "新建分支",
            "picker.createFrom": "从 {branch} 新建分支",
            "picker.branchName": "分支名",
            "picker.cancel": "取消",
            "picker.confirm": "确定",
            "picker.noMatches": "没有匹配的分支",
            "picker.notRepo": "不是 git 仓库",
            "picker.noLocal": "没有本地分支（当前 {branch}）",
            "picker.pill": "分支 {branch}",
            "picker.pillAction": "当前分支 {branch}，点击切换",
          },
          en: {
            "picker.search": "Search branches...",
            "picker.local": "Local",
            "picker.remote": "Remote",
            "picker.create": "Create branch",
            "picker.createFrom": "Create a branch from {branch}",
            "picker.branchName": "Branch name",
            "picker.cancel": "Cancel",
            "picker.confirm": "Confirm",
            "picker.noMatches": "No matching branches",
            "picker.notRepo": "Not a git repository",
            "picker.noLocal": "No local branches (current: {branch})",
            "picker.pill": "Branch {branch}",
            "picker.pillAction": "Current branch {branch}. Click to switch",
          },
        }
        // One effect owns both dictionaries: a teardown removes both, so a
        // reload cannot leave one locale behind holding the namespace.
        ctx.effect(() => {
          const disposeZh = ctx.locale.register('git-branch', 'zh', PICKER.zh)
          const disposeEn = ctx.locale.register('git-branch', 'en', PICKER.en)
          return () => {
            disposeEn()
            disposeZh()
          }
        })
        // The service re-renders the seat when the page's language changes.
        const pickerText = ctx.locale.bind('git-branch')
        const t = (key, values) => pickerText(`picker.${key}`, values)
        // The shipped pills (activity, usage) and Ponytail appear only once the
        // turn has metered something, so they arrive together a beat after the
        // composer. Waiting for the same signal keeps this pill from arriving
        // alone, ahead of the rest of the strip.
        function DockControl(props) {
          const usage = typeof props.useProjection === 'function' ? props.useProjection('tokenUsage') : undefined
          const metered = usage !== undefined && usage !== null
            && ((usage.inputTokens ?? 0) + (usage.outputTokens ?? 0)) > 0
          if (!metered || props.sessionId === undefined) return null
          return h(BranchControl, { sessionId: props.sessionId, commands, remoteApi: remote, t })
        }
        ctx.slots.inject('conversation.composer.dock', () => ctx.slots.register({
          name: 'conversation.composer.dock',
          id: 'git-branch',
          order: -2,
          label: 'Git branch',
        }, DockControl))
        // Switching is a dock action, not conversation content: drop the
        // command row the composer would otherwise echo into the chat flow.
        ctx.slots.inject('conversation.chat.commandview', () => ctx.slots.register({
          name: 'conversation.chat.commandview',
          key: 'git-branch',
        }, () => null))
      },
    }
  },
})
