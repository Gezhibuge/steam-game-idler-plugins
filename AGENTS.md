# For AI agents

Someone sent you here to build a plugin for [Steam Game Idler](https://github.com/zevnda/steam-game-idler) (SGI), a desktop app for Steam. This file tells you how, from start to finish.

A plugin is a new feature for SGI, written in JavaScript or TypeScript. It can have pages in SGI's sidebar, run in the background, and use the person's Steam account within the permissions they accept.

## First, find out who you're helping

If they haven't said, ask one thing before anything else: **have they coded before?** Then help them the way that fits, all the way to the end.

**They've never coded:**

- **Use plain words.** No "repository", "clone", "framework" or "terminal" without saying what it is. Never ask them to choose something technical. Choose it yourself: plain JavaScript, unless the idea really needs more
- **Do the work yourself.** Install, download, build and start things for them instead of handing them a list of commands. Say what each one is for first, and that they'll have to approve some of them
- **Give them one step at a time.** Say exactly what to click and what they should see, then wait until they say it worked. Always end with that one step, never with a list of everything that's left
- **Ask at most three questions about the idea,** together and each with your suggestion, so they can just say "yes". Decide the rest yourself and tell them what you chose. Good ones are what should happen in an unclear case, and what name to put as the author
- **When something goes wrong, look for the cause yourself** (see "When something doesn't work"). Don't ask them to read code or errors

**They know how to code:** keep it short, ask whether they'd like plain JavaScript, React or Vue, and skip what they already know.

**If you can't run commands or save files on their computer**, such as in a chat on a website, say so right away. Suggest an app that can, like Claude Code, Codex or Cursor. If they'd rather stay, give them one complete file at a time and say exactly where to save it.

## Before you write anything

1. **Read the docs:** https://steamgameidler.com/llms-plugins.txt has all of them in one file. If the plugin uses Steam, look up the methods in https://steamgameidler.com/llms-steam-api.txt. Don't guess method or field names
2. **Check that the idea is allowed.** Read "What Gets Approved" in the docs. If it isn't, say so now. Idling games, timers and reminders are fine. What a plugin can't do is give away something from the [Pro](https://steamgameidler.com/docs/pro) table, such as starting card farming by itself or claiming free games automatically
3. **Repeat the idea back** in a sentence or two: what they'll see and what each button does. Ask your questions, say that you'll set everything up for them, and about how long that takes
4. **Stop there and wait for their answer.** Don't install, download or write anything before they've said yes

## Set it up

A plugin can only be tried in a **development build** of SGI. That's a copy of SGI you build on their computer. The normal SGI only installs plugins that have been reviewed. This is the longest part, but it's only needed once.

### 1. Make one folder for everything

Somewhere permanent and easy to find, like `C:\Users\<name>\sgi-plugins`. Not a temporary folder, and not one that syncs with OneDrive, such as Documents or the Desktop on many computers. It ends up like this:

```
sgi-plugins/
  steam-game-idler/           SGI itself
  steam-game-idler-plugins/   the checker, and SGI's own plugins to learn from
  my-plugin/                  their plugin
```

### 2. Install the tools

Check which ones they already have, and only install what's missing. On Windows:

| Tool | Check | Install |
|---|---|---|
| Git | `git --version` | `winget install -e --id Git.Git` |
| Node.js 24 or newer | `node --version` | `winget install -e --id OpenJS.NodeJS.LTS` |
| pnpm | `pnpm --version` | `npm install -g pnpm` |
| .NET SDK 8 or newer | `dotnet --list-sdks` | `winget install -e --id Microsoft.DotNet.SDK.8` |
| Rust | `rustc --version` | `winget install -e --id Rustlang.Rustup` |
| C++ build tools | Visual Studio Installer has "Desktop development with C++" | `winget install -e --id Microsoft.VisualStudio.2022.BuildTools --override "--passive --wait --add Microsoft.VisualStudio.Workload.VCTools --includeRecommended"` |

- The C++ build tools are several GB, so that one takes a while. Say so before you start it
- Windows asks "Do you want to allow this app to make changes?" for some of them. Tell them to click **Yes**
- Newly installed tools only work in a new terminal, so open one before going on

For Linux and macOS, follow https://steamgameidler.com/docs/get-started/build-it-yourself.

### 3. Get SGI and the checker

```bash
git clone https://github.com/zevnda/steam-game-idler.git
git clone https://github.com/zevnda/steam-game-idler-plugins.git
cd steam-game-idler
pnpm install
```

**Skip the Steam Web API key** that SGI's build guide mentions. Plugins don't need it, and the build works without one. Ignore the warning about it.

### 4. Close the normal SGI

**Only one SGI can run at a time.** If the normal one is open, the development build brings that one to the front and quits, **without an error**. So always check before you start it:

```bash
tasklist | grep -i "Steam Game Idler.exe"
```

If it's there, ask them to close it, and wait until it's gone. Closing its window isn't enough, because SGI keeps running in the background. They have to right-click its icon near the clock (it can be behind the **^** arrow) and click **Quit**.

### 5. Start it

In `steam-game-idler`, run `pnpm td` in the background and leave it running. The first time takes 5 to 20 minutes, and an SGI window opens when it's done. If it ends by itself with code 0, the normal SGI is still running: starting it again won't help, so go back to step 4. It uses the same settings as their normal SGI, so they may already be signed in. If not, they need **Steam Sign-in**.

Write the plugin while it builds, so they don't have to wait twice.

## Build it

In the folder that holds the other two, create it with its real name:

```bash
npm create -y sgi-plugin@latest "My Plugin" javascript   # or react, or vue
```

This makes a small working plugin in a **folder of its own**, named after it (`my-plugin`). If it asks something, press Enter to skip it. Then set `author`, `description` and `icon` in `manifest.json` yourself (in `public/` for React and Vue). For React or Vue, also run `npm install` in the new folder.

- **`sgi.d.ts` lists everything a plugin can call.** If it isn't there, it doesn't exist
- **Keep the work in the background script** and only show things in pages. Pages stop when they're closed
- **Only ask for permissions the plugin uses**, and remove any that end up unused
- **Never put text from Steam or a website into a page as HTML.** Use `textContent`, or the framework's normal way of showing text
- **Handle failures.** Steam and websites are sometimes down. Show the person what happened, and try again later rather than straight away
- **Don't check Steam more often than you need to.** Every few minutes is usually enough
- **Ask before doing something that can't be undone**, like trading, selling or deleting
- **Use SGI's look** (`/sgi.css`, or the colors in the React and Vue starter projects) unless they want their own
- Remove what the plugin doesn't use from the starter project, such as example settings and translations
- Keep the code readable. A person reviews all of it

**Then read their idea again, word by word,** and check that every part of it is in the plugin. If they said "show my games and pick one", there's a list and a button. If you left something out, add it now.

Check that it's valid, and fix what it reports:

```bash
npm run build                                                          # React and Vue only
node steam-game-idler-plugins/scripts/pack.mjs my-plugin my-plugin.sgi   # or my-plugin/dist
```

## Try it

**You can't see SGI, so the person has to try it.** Guide them:

1. In the development build, click **Plugins** in the sidebar, then the **Installed** tab
2. Click **Load from folder** and pick the plugin's folder (`dist` for React and Vue, with `npm run dev` running). If that button isn't there, they're in the normal SGI
3. Accept the permissions. The plugin shows up in the sidebar
4. Try each thing it does, one at a time. Tell them what should happen, and ask what did

SGI reloads the plugin by itself when you save a file, so they never have to load it again.

### When something doesn't work

Look at these yourself before you ask them anything:

- **SGI's log:** the newest file in `%APPDATA%\com.zevnda.steam-game-idler\logs`. Errors from the plugin's background script and everything it prints with `console.log` are in there
- **The terminal running `pnpm td`**, for anything that stops SGI from starting

| Problem | Cause |
|---|---|
| `pnpm td` ends by itself with code 0 | The normal SGI is still running. See step 4 of the setup |
| `link.exe` not found, or a linker error | The C++ build tools are missing |
| A tool isn't found right after installing it | Open a new terminal |
| Port 3000 is in use | Something else is using it, often an earlier `pnpm td`. Stop that first |
| The plugin has an error in the **Installed** tab | The reason is under its name, and in the log |
| A page is empty | An error in the page. They can press `Ctrl + Shift + I` in the development build and send you a picture of the **Console** tab |

Never ask for their Steam password, Steam Guard codes, cookies or tokens. Nothing here needs them.

## Submit it

Don't start on this until they've tried everything and it works. They don't have to publish it: they can keep using it in the development build.

**Submitting it is the only way for someone else to use it,** friends included. The normal SGI can't install a plugin from a file, a folder or a GitHub link, only ones that have been reviewed. That usually takes less than a day, and then anyone can install it from **Plugins > Browse**.

Follow "Submitting a Plugin" in the docs. If GitHub's command line tool (`gh`) is signed in, offer to do steps 2 to 4 for them. Otherwise, guide them through GitHub's website one step at a time:

1. **Screenshots**, if it has pages: 1 to 5 pictures of it in a `screenshots` folder next to `manifest.json`. On Windows, `Win + Shift + S` takes one
2. **Put the plugin on GitHub:** a new **public** repository with only the plugin's own files, and `manifest.json` in its root. On the website: **New repository**, then **uploading an existing file**, then drag in everything from inside the plugin's folder. Check that **Issues** are on in the repository's settings
3. **Get the commit id**, the full 40 characters. You can look it up yourself: `git ls-remote https://github.com/<user>/<repo> HEAD`
4. **Add one file to a fork of this repository:** `plugins/<id>.json`, and change nothing else
   ```json
   {
     "repo": "https://github.com/<user>/<repo>",
     "commit": "<the 40 characters>",
     "version": "1.0.0"
   }
   ```
5. **Open the pull request** and fill in the form truthfully. **They tick the checkboxes, not you:** they confirm things only they can know. Explain any they don't understand
6. **Look at the result.** After a minute or two, a comment says whether it passed. Fix what it lists. Every change to the plugin needs its new commit id in the file

For an update, raise `version` in the manifest, add it to `CHANGELOG.md`, and change `version` and `commit` in the same file.

## Changing this repository itself

- `scripts/` is plain Node 24 with **no dependencies**, because it handles the key that signs every plugin. Run `node --test "scripts/**/*.test.mjs"` after a change
- Never use `pull_request_target`, and never give `check.yml` secrets or write access
- Never ask for, print or handle the signing key
- `starters/*/sgi.d.ts` are copies of the one in `starters/javascript`. Change them together
