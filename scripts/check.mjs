// Syntax- and manifest-check every plugin package before install or pack.
import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const PACKAGES = join(ROOT, 'packages')

/** Expand one `files` entry (`locale/*.json` or a plain path) inside `dir`. */
function resolveEntry(dir, entry) {
  const star = entry.indexOf('*')
  if (star < 0) return existsSync(join(dir, entry)) ? [entry] : []
  const prefix = entry.slice(0, entry.lastIndexOf('/', star) + 1)
  const suffix = entry.slice(star + 1)
  let names
  try {
    names = readdirSync(join(dir, prefix))
  } catch {
    return []
  }
  return names.filter((name) => name.endsWith(suffix)).map((name) => join(prefix, name))
}

const packages = readdirSync(PACKAGES).filter((name) => {
  try {
    return statSync(join(PACKAGES, name)).isDirectory()
  } catch {
    return false
  }
})
if (packages.length === 0) throw new Error('no packages under packages/')

let failed = false
for (const name of packages) {
  const dir = join(PACKAGES, name)
  const manifest = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'))
  const problems = []
  if (typeof manifest.name !== 'string' || manifest.name === '') problems.push('package.json has no name')
  const patch = manifest.dsh?.bundle?.patch
  if (patch === undefined) problems.push('package.json has no dsh.bundle.patch')
  else if (!existsSync(join(dir, patch))) problems.push(`missing patch file ${patch}`)

  // Every declared file must exist, and the patch and locales among them must parse.
  const shipped = []
  for (const entry of manifest.files ?? []) {
    const matched = resolveEntry(dir, entry)
    if (matched.length === 0) problems.push(`files entry matches nothing: ${entry}`)
    shipped.push(...matched)
  }
  for (const file of shipped.filter((entry) => entry.endsWith('.js'))) {
    try {
      execFileSync(process.execPath, ['--check', join(dir, file)], { stdio: 'pipe' })
    } catch (error) {
      problems.push(`${file}: ${error.stderr?.toString().split('\n').slice(0, 3).join(' ')}`)
    }
  }
  for (const file of shipped.filter((entry) => entry.endsWith('.json'))) {
    try {
      JSON.parse(readFileSync(join(dir, file), 'utf8'))
    } catch (error) {
      problems.push(`${file}: ${error.message}`)
    }
  }
  try {
    const yaml = readFileSync(join(dir, 'cordis.patch.yml'), 'utf8')
    if (!/^- insert:/m.test(yaml)) problems.push('cordis.patch.yml has no insert list')
  } catch {
    /* the missing patch is reported above */
  }

  if (problems.length > 0) {
    failed = true
    console.error(`✗ ${name}`)
    for (const problem of problems) console.error(`  - ${problem}`)
  } else {
    console.log(`✓ ${name} (${shipped.length} files)`)
  }
}
if (failed) process.exitCode = 1
