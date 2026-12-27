<div align="center">
<h1>Steam Game Idler Plugins</h1>

Community made plugins for **[Steam Game Idler](https://github.com/zevnda/steam-game-idler)** (SGI). Browse plugins that add new features to the app, or learn how to build your own, from simple tweaks to complex tools.

[![Discord][discord]](https://discord.com/invite/5kY2ZbVnZ8)
</div>

# Installing a Plugin

1. Sign in to SGI with **[Steam Sign-in](https://steamgameidler.com/docs/get-started/how-to-sign-in#steam-sign-in)**. Plugins don't work with Local Sign-in
2. Click **Plugins** in the sidebar, then open the **Browse** tab
3. Click a plugin to see its screenshots, what it does and who made it
4. Click **Install**. SGI shows you everything the plugin will be able to do
5. If you're happy with that, click **Allow and install**

Some plugins get added under **Plugins** in the sidebar, and some just work in the background with no extra UI. To change a plugin's settings, or to update it, turn it off or remove it, go to the **Plugins → Installed** tab.

# Building a Plugin

You can build anything from a small background tool to a full feature with its own pages.

Get started by reading the **[plugin docs](https://steamgameidler.com/docs/plugins)**, and explore the **[starter](./starters)** projects written in plain JavaScript, React and Vue for you to learn from.

Using an AI agent, such as Claude Code, Codex or Cursor? Give it this:

```text
Help me build a plugin for Steam Game Idler.

First read https://raw.githubusercontent.com/zevnda/steam-game-idler-plugins/main/AGENTS.md
and follow it. Ask me about anything that isn't clear before you start.

My plugin should: [describe what you want it to do]
```

# Submitting a Plugin

The **[submission guide](https://steamgameidler.com/docs/plugins/submitting)** covers every step, as well as how to ensure your plugin gets approved.

* **Your code stays in your own repository**. It has to be public, and you only submit a link to it here
* **Every version is reviewed and approved** before it can be installed by users, including updates, usually within a day. Complex plugins, or ones with risky permissions, can take longer
* **Building, signing and hosting is done for you**, and SGI tells users when there's an update to your plugin
* **Plugins have to be free of ads, tracking and crypto mining**, and can't offer **[SGI Pro](https://steamgameidler.com/pro)** features

# Plugins

<!-- plugins:start - written by scripts/readme.mjs, so changes here get replaced -->

## Made by SGI

* **[Discord Remote](./official/discord-remote)** - Control SGI from a Discord server, and see how your idling, card farming and achievements are going
* **[Free Game Alerts](./official/free-game-alerts)** - See what Epic and GOG are giving away, and get a notification for each new game
* **[Steam Chat](./official/steam-chat)** - Chat with Steam friends and groups, and reply automatically while you idle
* **[Trade Manager](./official/trade-manager)** - Send and answer trade offers, spot bad ones, and swap spare trading cards

## Made by the Community

Nothing here yet. Yours could be the first, see [Building a Plugin](#building-a-plugin).

<!-- plugins:end -->

# Are Plugins Safe?

Some plugins are made by developers who are not affiliated with SGI. Every version of every plugin is reviewed before it's published, and SGI only allows users to install or update plugins that have been through this review process. Plugins can't see your password or sign-in details, and can only do what their permissions allow, which you review and agree to before installing.

Plugins are also required to have their source available to the public, so audit plugins if you can. All plugins have a link to their source in the plugin's details page in SGI.

**You install plugins at your own risk**, so check their permissions and who made them before installing. 

Found a problem with one? **[Report it here](https://github.com/zevnda/steam-game-idler-plugins/issues/new/choose)**. If it could be used to harm people, **[report it privately](./SECURITY.md)** instead

[discord]: https://img.shields.io/discord/1445588897076871277?label=Discord&style=flat-square&color=%236577e6
