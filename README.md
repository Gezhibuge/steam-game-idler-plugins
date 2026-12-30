<div align="center">
<h1>Steam Game Idler Plugins</h1>

Community made plugins for **[Steam Game Idler](https://github.com/zevnda/steam-game-idler)** (SGI). Browse plugins that add new features to the app, or learn how to build your own, from simple tweaks to complex tools.

[![Discord][discord]](https://discord.com/invite/5kY2ZbVnZ8)
</div>

# Installing a Plugin

Plugins are installed from inside SGI, in **Plugins → Browse**. See the **[plugins guide](https://steamgameidler.com/docs/features/plugins)** for the full steps, and how to update, turn off or remove them.

# Building a Plugin

You can build anything from a small background tool to a full feature with its own pages.

Start one with a single command, in plain JavaScript, React or Vue:

```bash
npm create sgi-plugin@latest
```

The **[quick start](https://steamgameidler.com/docs/plugins/quick-start)** shows how to load it in SGI and change it, and the **[plugin docs](https://steamgameidler.com/docs/plugins)** explain everything it can do.

**Want an AI agent to build it for you?** Claude Code, Codex, Cursor and others can, even if you don't know how to code. Give it this, or read [how it works](https://steamgameidler.com/docs/plugins/ai-agents) first:

```text
Help me build a plugin for Steam Game Idler.

First read https://raw.githubusercontent.com/zevnda/steam-game-idler-plugins/main/AGENTS.md
and follow it.

My plugin should: [describe what you want it to do]
Have I coded before: [never / a little / yes]
```

# Submitting a Plugin

Your code stays in your own public repository, and you only submit a link to it here. See the **[submission guide](https://steamgameidler.com/docs/plugins/submitting)** for the full steps, the rules and how reviews work.

# Translating a Plugin

Help make the official plugins available in your language. It takes no coding and nothing to install. See the **[translation guide](./TRANSLATING.md)**.

# Plugins

<!-- plugins:start - written by scripts/readme.mjs, so changes here get replaced -->

### Official

| Plugin | What it does |
|---|---|
| **[Discord&nbsp;Remote](./official/discord-remote)** | Get notified in Discord about card drops, achievements, free games and more, and control SGI from your own server |
| **[Free&nbsp;Game&nbsp;Alerts](./official/free-game-alerts)** | See what Epic, GOG, itch.io and other stores are giving away, and get a notification for new games |
| **[Steam&nbsp;Chat](./official/steam-chat)** | Chat with Steam friends and groups, and reply automatically while you idle |
| **[Trade&nbsp;Manager](./official/trade-manager)** | Send and answer trade offers, spot bad ones, and swap spare trading cards |

### Community

Nothing here yet. Yours could be the first, see [Building a Plugin](#building-a-plugin).

<!-- plugins:end -->

# Are Plugins Safe?

Some plugins are made by developers who are not affiliated with SGI. Every version of every plugin is reviewed before it's published, and SGI only allows users to install or update plugins that have been through this review process. Plugins can't see your password or sign-in details, and can only do what their permissions allow, which you review and agree to before installing.

Plugins are also required to have their source available to the public, so audit plugins if you can. All plugins have a link to their source in the plugin's details page in SGI.

**You install plugins at your own risk**, so check their permissions and who made them before installing.

Found a problem with one? **[Report it here](https://github.com/zevnda/steam-game-idler-plugins/issues/new/choose)**. If it could be used maliciously, **[report it privately](./SECURITY.md)** instead.

[discord]: https://img.shields.io/discord/1445588897076871277?label=Discord&style=flat-square&color=%236577e6
