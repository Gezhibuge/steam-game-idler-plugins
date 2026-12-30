#!/usr/bin/env node
// Starts a plugin for SGI, from the starter projects in this repository:
//   npm create sgi-plugin@latest [name] [javascript|react|vue]
//   npm create sgi-plugin@latest types     gets the newest types, in a plugin's folder
//
// The projects are downloaded each time, so changing one doesn't take a new version of this.
import { execFileSync, spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import {
  filesFor,
  idFrom,
  isEmpty,
  nameFrom,
  problemWithName,
  readTarball,
  STARTERS,
  typesFor,
} from './lib.mjs'
import * as ui from './ui.mjs'

const REPOSITORY = 'https://codeload.github.com/zevnda/steam-game-idler-plugins/tar.gz/main'
const DOCS = 'https://steamgameidler.com/docs/plugins'
const USAGE = `Usage:
  npm create sgi-plugin@latest [name] [${Object.keys(STARTERS).join('|')}]
  npm create sgi-plugin@latest types     Get the newest types, in your plugin's folder`

/** Something the person can do something about, so it's shown without a stack trace. */
class Problem extends Error {}

const isInteractive = Boolean(process.stdin.isTTY && process.stdout.isTTY)

async function download() {
  let response
  try {
    response = await fetch(REPOSITORY, { signal: AbortSignal.timeout(60_000) })
    if (response.ok) return readTarball(Buffer.from(await response.arrayBuffer()))
  } catch {
    throw new Problem("Couldn't reach GitHub. Check your internet connection and try again.")
  }
  throw new Problem(`GitHub answered ${response.status}. Try again later.`)
}

function write(folder, files) {
  for (const [name, bytes] of Object.entries(files)) {
    const file = path.join(folder, name)
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, bytes)
  }
}

/** Whether it worked. Its own output is only noise next to the questions. */
const installPackages = folder =>
  new Promise(resolve => {
    // One text with a shell, because npm is a .cmd file on Windows.
    spawn('npm install --no-audit --no-fund', { cwd: folder, shell: true, stdio: 'ignore' })
      .on('error', () => resolve(false))
      .on('close', code => resolve(code === 0))
  })

/** What they call themselves in Git, which is often the name they want. */
function gitName() {
  try {
    const options = { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 3000 }
    return execFileSync('git', ['config', 'user.name'], options).trim()
  } catch {
    return ''
  }
}

const problemWithFolder = folder =>
  fs.existsSync(folder) && (!fs.statSync(folder).isDirectory() || fs.readdirSync(folder).length > 0)
    ? `There's already something called "${folder}" here. Pick another name.`
    : null
const problemWith = name => problemWithName(name) ?? problemWithFolder(idFrom(name))

async function create([givenName, givenStarter, ...rest]) {
  if (rest.length > 0) throw new Problem(`Put quotes around a name with spaces.\n\n${USAGE}`)
  if (givenStarter && !Object.hasOwn(STARTERS, givenStarter))
    throw new Problem(`There's no "${givenStarter}" starter project.\n\n${USAGE}`)
  const problem = givenName && problemWith(givenName)
  if (problem) throw new Problem(problem)
  if (!givenName && !isInteractive) throw new Problem(`A plugin needs a name.\n\n${USAGE}`)

  ui.intro('Create a plugin for Steam Game Idler')
  const current = path.basename(process.cwd())
  // Someone who made a folder for it first would otherwise get another one inside that.
  const isHere =
    isInteractive &&
    !givenName &&
    isEmpty(fs.readdirSync('.')) &&
    (await ui.askChoice(`You're in an empty folder, "${current}". Use it for your plugin?`, [
      { value: true, label: 'Yes' },
      { value: false, label: 'No', hint: 'Make a new folder inside it' },
    ]))
  const suggested = isHere ? nameFrom(current) : ''
  const name =
    givenName ||
    (await ui.askText("What's your plugin called?", {
      hint: 'Such as Trade Helper',
      check: isHere ? problemWithName : problemWith,
      filledIn: problemWithName(suggested) ? '' : suggested,
    }))
  const description =
    isInteractive &&
    (await ui.askText('What does it do?', {
      hint: 'One sentence, shown in SGI. You can leave it empty and add it later',
      check: answer => ([...answer].length > 300 ? 'Use up to 300 characters.' : null),
      empty: 'Not yet',
    }))
  const starter =
    givenStarter ??
    (isInteractive
      ? await ui.askChoice(
          'What do you want to build it with?',
          Object.entries(STARTERS).map(([value, about]) => ({ value, ...about })),
        )
      : 'javascript')
  const author =
    (isInteractive &&
      (await ui.askText("What's your name?", {
        hint: 'Everyone sees it on your plugin, so it can be a nickname',
        check: answer => ([...answer].length > 60 ? 'Use up to 60 characters.' : null),
        empty: 'Not yet',
        filledIn: gitName(),
      }))) ||
    'Your name'
  const isBuilt = starter !== 'javascript'
  const wantsInstall =
    isBuilt &&
    isInteractive &&
    (await ui.askChoice('Install its packages now?', [
      { value: true, label: 'Yes' },
      { value: false, label: 'No', hint: 'Run npm install yourself' },
    ]))

  const folder = isHere ? process.cwd() : path.resolve(idFrom(name))
  await ui.during('Getting the starter project', 'Got the starter project', async () =>
    write(folder, filesFor(await download(), starter, { name, author, description })),
  )
  const isInstalled =
    wantsInstall &&
    (await ui.during(
      'Installing packages',
      worked =>
        worked ? 'Installed the packages' : "Couldn't install the packages, so that's a step below",
      () => installPackages(folder),
    ))

  const steps = [
    ...(isBuilt && !isHere ? [ui.cyan(`cd ${path.basename(folder)}`)] : []),
    ...(isBuilt && !isInstalled ? [ui.cyan('npm install')] : []),
    ...(isBuilt ? [`${ui.cyan('npm run dev')}, and leave it running`] : []),
    `In a development build of SGI, open ${ui.bold('Plugins > Installed')}`,
    `Click ${ui.bold('Load from folder')} and pick ${isBuilt ? `the ${ui.bold('dist')} folder inside it` : 'the folder'}`,
  ]
  ui.note([
    `${ui.bold(name)} is in ${ui.folderLink(folder)}`,
    '',
    ui.bold("What's next"),
    ...steps.map((step, i) => `${ui.dim(`${i + 1}.`)} ${step}`),
  ])
  ui.outro(`No development build yet? ${ui.cyan(`${DOCS}/quick-start`)}`)
}

async function updateTypes() {
  const has = name => fs.existsSync(name)
  if (!has('manifest.json') && !has('public/manifest.json'))
    throw new Problem("There's no manifest.json here. Run this in your plugin's folder.")
  ui.intro('Update the types')
  const files = typesFor(
    await ui.during('Getting the newest types', 'Got the newest types', download),
    has,
  )
  write('.', files)
  ui.outro(`Saved ${Object.keys(files).join(' and ')}`)
}

const args = process.argv.slice(2)
try {
  if (args.some(arg => arg === '--help' || arg === '-h')) console.log(USAGE)
  else if (args[0] === 'types' && args.length === 1) await updateTypes()
  else await create(args.map(arg => arg.trim()))
} catch (error) {
  if (error instanceof Problem) ui.showProblem(error.message)
  else console.error(error)
  process.exitCode = 1
}
