# For AI agents

Someone sent you here to build a plugin for [Steam Game Idler](https://github.com/zevnda/steam-game-idler) (SGI), a desktop app for Steam. This file tells you how, from start to finish.

A plugin is a new feature for SGI, written in JavaScript or TypeScript. It can have pages in SGI's sidebar, run in the background, and use the person's Steam account within the permissions they accept.

## Before you start

1. **Read the docs:** https://steamgameidler.com/llms-plugins.txt has all of them in one file. If it uses Steam, look up the methods in https://steamgameidler.com/llms-steam-api.txt. Don't guess method or field names.
2. **Check that it's allowed.** Read "What Gets Approved" in the docs. If the idea isn't allowed, say so before writing anything.
3. **Ask about anything unclear:** what it should do, what its pages should show, and whether they'd like plain JavaScript, React or Vue. If they don't mind, use plain JavaScript for something small and React for bigger pages.

## Set it up

The plugin goes in **its own folder and its own repository**, not in this one.

```bash
git clone https://github.com/zevnda/steam-game-idler-plugins.git
cp -r steam-game-idler-plugins/starters/javascript my-plugin   # or react, or vue
```

For React or Vue, run `npm install` in the new folder. Then change `id`, `name`, `author`, `description` and `icon` in `manifest.json` (in `public/` for React and Vue).

To run it, the person needs a **development build of SGI**: the normal app only installs reviewed plugins. If they don't have one, help them follow https://steamgameidler.com/docs/get-started/build-it-yourself.

## Build it

- **`sgi.d.ts` lists everything a plugin can call.** If it isn't there, it doesn't exist.
- **Keep the work in the background script** and only show things in pages. Pages stop when they're closed.
- **Only ask for permissions the plugin uses**, and remove any that end up unused.
- **Never put text from Steam or a website into a page as HTML.** Use `textContent`, or the framework's normal way of showing text.
- **Handle failures.** Steam and websites are sometimes down. Show the person what happened, and try again later rather than straight away.
- **Don't check Steam more often than you need to.** Every few minutes is usually enough.
- **Ask before doing something that can't be undone**, like trading, selling or deleting.
- **Use SGI's look** (`/sgi.css`, or the colors in the React and Vue starter projects) unless they want their own.
- Keep the code readable. A person reviews all of it.

## Test it

You can check that it's valid and builds:

```bash
npm run build                                                          # React and Vue
node steam-game-idler-plugins/scripts/pack.mjs my-plugin my-plugin.sgi   # or my-plugin/dist
```

**You can't test whether it works.** That needs SGI and a Steam account, so ask the person to:

1. Start SGI with `pnpm td` and sign in with Steam Sign-in
2. Open **Plugins > Installed**, click **Load from folder** and pick the plugin's folder (`dist` for React and Vue, with `npm run dev` running)
3. Try each feature, and tell you what happens

SGI reloads the plugin when a file is saved. Problems show up in the **Installed** tab and in the terminal running SGI.

Never ask for their Steam password, Steam Guard codes, cookies or tokens. Nothing here needs them.

## Submit it

Only once the person has tested it and says they want to publish it:

1. Help them put it in a **public** GitHub repository, with screenshots in a `screenshots` folder if it has pages
2. Fork this repository and add `plugins/<id>.json`, as described in "Submitting a Plugin" in the docs. Change nothing else
3. Open a pull request and fill in the template truthfully. **The person ticks the checkboxes, not you:** they confirm things only they can know

For an update, raise `version` in the manifest, add it to `CHANGELOG.md`, and change `version` and `commit` in the same file.

## Changing this repository itself

- `scripts/` is plain Node 24 with **no dependencies**, because it handles the key that signs every plugin. Run `node --test "scripts/**/*.test.mjs"` after a change
- Never use `pull_request_target`, and never give `check.yml` secrets or write access
- Never ask for, print or handle the signing key
- `starters/*/sgi.d.ts` are copies of the one in `starters/javascript`. Change them together
