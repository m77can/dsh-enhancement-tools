// Host half: status parsing against real repositories, and the `/git-branch`
// command driven end to end on a temporary repo.
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'

import { apply, parseStatus } from '../index.js'

const gitIn = (dir, ...args) => execFileSync('git', args, { cwd: dir, encoding: 'utf8' })
const tempRepo = (initArgs) => {
  const dir = mkdtempSync(join(tmpdir(), 'git-branch-test-'))
  execFileSync('git', ['init', '-q', ...initArgs], { cwd: dir })
  return dir
}
const listRefs = (dir) => spawnSync(
  'git',
  ['for-each-ref', '--format=%(refname)', 'refs/heads', 'refs/remotes'],
  { cwd: dir, encoding: 'utf8' },
).stdout
const currentBranch = (dir) => spawnSync('git', ['branch', '--show-current'], { cwd: dir, encoding: 'utf8' }).stdout

// given: a directory outside any work tree
assert.equal(parseStatus('', ''), null, 'a directory outside git has no branch state')

// given: a repo whose HEAD names a branch that has no commit yet (unborn)
const unborn = tempRepo(['-b', 'main'])
assert.deepEqual(
  parseStatus(currentBranch(unborn), listRefs(unborn)),
  { current: 'main', local: ['main'], remote: [] },
  'the unborn branch is still the branch the user is on',
)

// given: two committed branches and a remote-tracking ref
const repo = tempRepo(['-b', 'main'])
gitIn(repo, 'commit', '-q', '--allow-empty', '-m', 'init')
gitIn(repo, 'branch', 'feature/a')
gitIn(repo, 'update-ref', 'refs/remotes/origin/main', 'HEAD')
gitIn(repo, 'update-ref', 'refs/remotes/origin/HEAD', 'HEAD')
assert.deepEqual(
  parseStatus(currentBranch(repo), listRefs(repo)),
  { current: 'main', local: ['feature/a', 'main'], remote: ['origin/main'] },
  'every local branch is listed once, including the current one; remote HEAD is skipped',
)

// The command is the single entrypoint the Client uses for both reading and switching.
const registered = []
apply({
  get: (name) => (name === 'workingDirectory' ? { get: () => repo } : undefined),
  effect: (fn) => fn(),
  commands: { register: (definition) => { registered.push(definition); return () => {} } },
})
assert.equal(registered.length, 1)
const command = registered[0]
assert.equal(command.name, 'git-branch')
const run = (rawInput) => command.handler({ agent: { session: {} }, rawInput })
const payload = (result) => JSON.parse(result.text)

// when: the picker reads the state
let result = await run(' ')
assert.equal(result.kind, 'success')
assert.deepEqual(payload(result).status, { current: 'main', local: ['feature/a', 'main'], remote: ['origin/main'] })

// when: the user picks another branch
result = await run('feature/a')
assert.equal(result.kind, 'success')
assert.equal(payload(result).status.current, 'feature/a')
assert.ok(payload(result).status.local.includes('main'), 'the branch it left is still offered')

// when: the user creates a branch
result = await run('create feature/b')
assert.equal(result.kind, 'success')
assert.equal(payload(result).status.current, 'feature/b')

// when: the branch does not exist
result = await run('no-such-branch')
assert.equal(result.kind, 'error')
assert.match(result.text, /not found|did not match|invalid/i)

// when: `create` names no branch, nothing is switched and the call reports why
result = await run('create ')
assert.equal(result.kind, 'error')
assert.match(result.text, /missing branch name/)

// when: a bare command only reads
result = await run('')
assert.equal(result.kind, 'success')
assert.equal(payload(result).status.current, 'feature/b')

console.log('git-branch host ok')
