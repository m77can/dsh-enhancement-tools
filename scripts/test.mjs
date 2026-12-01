// Run every test file a package declares under test/.
import { spawnSync } from 'node:child_process'
import { readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const PACKAGES = join(ROOT, 'packages')

let failed = false
for (const name of readdirSync(PACKAGES)) {
  const dir = join(PACKAGES, name)
  if (!statSync(dir).isDirectory()) continue
  let tests
  try {
    tests = readdirSync(join(dir, 'test')).filter((file) => file.endsWith('.test.mjs')).sort()
  } catch {
    continue
  }
  for (const file of tests) {
    const run = spawnSync(process.execPath, [join(dir, 'test', file)], { stdio: 'inherit' })
    if (run.status !== 0) {
      failed = true
      console.error(`✗ ${name}/${file}`)
    }
  }
}
if (failed) process.exitCode = 1
