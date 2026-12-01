import { spawn } from 'node:child_process'

// Host half of the git-branch bundle: runs `git` and registers the
// `/git-branch` command. The Client half has one supported way to reach a Host
// operation, `ctx.remote.commands.execute`, so the picker calls this command;
// the command's result text is the JSON branch state.
export const inject = ['commands']

const GIT_TIMEOUT_MS = 15000

function runGit(cwd, args) {
  return new Promise((resolve) => {
    const child = spawn('git', args, {
      cwd,
      windowsHide: true,
      env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
    })
    let stdout = ''
    let stderr = ''
    const timer = setTimeout(() => child.kill('SIGKILL'), GIT_TIMEOUT_MS)
    child.stdout.on('data', (chunk) => { stdout += chunk })
    child.stderr.on('data', (chunk) => { stderr += chunk })
    // A missing git binary or a deleted cwd arrives here, not as a rejection.
    child.on('error', (error) => { clearTimeout(timer); resolve({ code: -1, stdout: '', stderr: error.message }) })
    child.on('close', (code) => { clearTimeout(timer); resolve({ code: code ?? -1, stdout, stderr }) })
  })
}

/**
 * The branch state the Client renders. Pure: empty output means "not a git work
 * tree", and the Client hides the control for that. The current branch stays in
 * `local` so the picker lists every branch once, the current one checked.
 */
export function parseStatus(branchOut, listOut) {
  const current = branchOut.split('\n')[0].trim()
  if (current === '') return null
  const local = []
  const remote = []
  // Full refnames, not `%(refname:short)`: a local branch named like a remote
  // (e.g. `origin`) makes the short form ambiguous and loses its namespace.
  for (const ref of listOut.split('\n').map((line) => line.trim()).filter(Boolean)) {
    if (ref.startsWith('refs/heads/')) {
      local.push(ref.slice('refs/heads/'.length))
    } else if (ref.startsWith('refs/remotes/')) {
      const short = ref.slice('refs/remotes/'.length)
      if (!short.endsWith('/HEAD')) remote.push(short)
    }
  }
  // An unborn HEAD names a branch whose ref does not exist yet (no commit):
  // it is still the branch the user is on, so list it once.
  if (!local.includes(current)) local.unshift(current)
  return { current, local, remote }
}

async function readStatus(cwd) {
  const [branchOut, listOut] = await Promise.all([
    runGit(cwd, ['branch', '--show-current']),
    runGit(cwd, ['for-each-ref', '--format=%(refname)', 'refs/heads', 'refs/remotes']),
  ])
  return parseStatus(branchOut.stdout, listOut.stdout)
}

const success = (value) => ({ kind: 'success', text: JSON.stringify(value) })
const failure = (text) => ({ kind: 'error', text })

export function apply(ctx) {
  ctx.effect(() => ctx.commands.register({
    name: 'git-branch',
    description: 'Read or switch the git branch of this session\'s workspace',
    input: { hint: '[branch name | create <new branch>]' },
    handler: async ({ agent, rawInput }) => {
      const cwd = ctx.get('workingDirectory').get(agent.session)
      const input = rawInput.trim()
      // The picker always names the branch, so the bare form reads the state
      // and a styled `-b` is accepted for a typed invocation.
      const create = input === 'create' || input.startsWith('create ')
      const branch = create ? input.slice('create'.length).trim() : input
      // No branch named at all reads the state; `create` without a name is an error.
      if (branch === '' && !create) return success({ status: await readStatus(cwd) })
      if (branch === '') return failure('git-branch: missing branch name after `create`')
      const result = await runGit(cwd, create ? ['switch', '-c', branch] : ['switch', branch])
      if (result.code !== 0) return failure((result.stderr || result.stdout).trim() || `git exited with ${result.code}`)
      return success({ status: await readStatus(cwd) })
    },
  }))
}
