// Builds one plugin: node scripts/build.mjs <id> <output folder>
//
// This can run the developer's own build, so whatever runs it must hold no secrets, and nothing it
// leaves behind is trusted: the next job checks it again from scratch.
//
// If it can't be built, the reason goes in "problem.txt" for the review to pass on.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fetchSource, readEntry, sourceLink } from './lib/entry.mjs'
import { packLocales } from './lib/locales.mjs'
import { screenshotsIn } from './lib/manifest.mjs'
import { packFolder } from './lib/pack.mjs'
import { writeZip } from './lib/zip.mjs'

const [, , id, output] = process.argv

try {
  await build()
} catch (error) {
  fs.mkdirSync(output, { recursive: true })
  fs.writeFileSync(path.join(output, 'problem.txt'), error.message)
  throw error
}

async function build() {
  const entry = readEntry(id)
  const work = fs.mkdtempSync(path.join(fs.realpathSync(process.env.RUNNER_TEMP ?? '.'), 'build-'))
  const { top, commit } = fetchSource(entry, path.join(work, 'source'))

  let folder = top
  const has = file => fs.existsSync(path.join(top, file))
  const scripts = has('package.json')
    ? (JSON.parse(fs.readFileSync(path.join(top, 'package.json'), 'utf8')).scripts ?? {})
    : {}
  if (scripts.build) {
    // Only what a build needs. The rest of the environment is about this repository.
    const { PATH, HOME } = process.env
    const run = (...command) => {
      try {
        execFileSync(command[0], command.slice(1), {
          cwd: top,
          stdio: 'inherit',
          env: { PATH, HOME, CI: 'true' },
        })
      } catch {
        throw new Error(`"${command.join(' ')}" failed. The "build" check's log shows why.`)
      }
    }
    if (has('pnpm-lock.yaml')) {
      run('corepack', 'pnpm', 'install', '--frozen-lockfile')
      run('corepack', 'pnpm', 'run', 'build')
    } else if (has('package-lock.json')) {
      run('npm', 'ci', '--no-audit', '--no-fund')
      run('npm', 'run', 'build')
    } else
      throw new Error(
        'a plugin with a build needs its package-lock.json or pnpm-lock.yaml committed.',
      )
    folder = path.join(top, 'dist')
    if (!fs.existsSync(folder))
      throw new Error('the build has to put the finished plugin in a "dist" folder.')
  }

  let files = await packFolder(folder)
  // Only SGI's own plugins are translated this way.
  if (entry.inHere) files = packLocales(files)
  if (files['manifest.json']) {
    // Set here so it's always the approved code, whatever the developer wrote.
    const manifest = { ...JSON.parse(files['manifest.json']), source: sourceLink(entry, commit) }
    files['manifest.json'] = Buffer.from(JSON.stringify(manifest, null, 2))
    // This repository's own license lets anyone copy a plugin and change it, "pro" included.
    if (manifest.pro && !fs.readdirSync(top).some(name => /^licen[cs]e(\.|$)/i.test(name)))
      throw new Error('a PRO plugin needs a LICENSE file of its own.')
  }
  fs.mkdirSync(path.join(output, 'screenshots'), { recursive: true })
  fs.writeFileSync(path.join(output, 'plugin.zip'), writeZip(files))

  // Made smaller here so developers don't have to.
  const screenshots = path.join(top, 'screenshots')
  for (const [i, name] of screenshotsIn(
    fs.existsSync(screenshots) ? fs.readdirSync(screenshots) : [],
  )
    .slice(0, 5)
    .entries()) {
    const to = path.resolve(output, 'screenshots', `${i + 1}.webp`)
    execFileSync('cwebp', ['-quiet', '-q', '85', path.join(screenshots, name), '-o', to], {
      stdio: 'inherit',
    })
  }
  console.log(`built ${id} ${entry.version}`)
}
