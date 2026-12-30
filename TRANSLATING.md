# Translating SGI's Plugins

You can help translate the official plugins into your language. You don't have to install anything or know how to code, and you can do it all on GitHub.

This is only for the plugins themselves. SGI is translated on [Crowdin](https://crowdin.com/project/steam-game-idler).

## Which File

Each plugin has a file for every language SGI has:

| Plugin           | Files                                                                    |
| ---------------- | ------------------------------------------------------------------------ |
| Discord Remote   | [official/discord-remote/locales](./official/discord-remote/locales)     |
| Free Game Alerts | [official/free-game-alerts/locales](./official/free-game-alerts/locales) |
| Steam Chat       | [official/steam-chat/locales](./official/steam-chat/locales)             |
| Trade Manager    | [official/trade-manager/locales](./official/trade-manager/locales)       |

Chinese is `zh-CN.json`, German is `de-DE.json`, and so on. If your language isn't there, SGI has to support it first, so start on Crowdin.

## How to Translate

1. Open the file and click the pencil at the top right. GitHub makes a copy of the project for you
2. The English is on the left. Write your translation between the empty quotes on the right:

   ```json
   "Check now": "立即检查",
   ```

3. Click **Commit changes**, then **Propose changes** and **Create pull request**

You don't have to finish a file. Anything left as `""` stays in English until someone translates it. Doing more than one plugin? Send a pull request for each.

## Good to Know

- **Everything is in that one file**, also the plugin's name, description and settings. Leave the name `""` if it sounds better in English
- **Only change what's on the right.** The English on the left is how the plugin finds your translation
- **Keep anything in `{ }` as it is**, such as `{name}` or `{count}`. It's replaced with a name or a number. You can put it anywhere in the sentence
- **Keep `**`, `#` and commands** like `/setup`. They're for Discord
- **Some texts have more than one form**, because words change after a number in many languages. `one` is for 1, and `other` is for the rest. Polish and Russian have `one`, `few` and `many`:

  ```json
  "{count} items": {
    "one": "{count} предмет",
    "few": "{count} предмета",
    "many": "{count} предметов"
  },
  ```

- **Use the same words SGI does** for things like Card Farming or the Achievement Unlocker. Set SGI to your language to see them
- **Keep it about as short as the English**, especially on buttons
- Need a quote inside a text? Write `\"`

## What Happens Next

An automatic check looks for mistakes like a missing `{name}`, and shows them under the line they're on. If you're new here, it starts once we've allowed it. After that, someone reads your translation, and it reaches everyone with the plugin's next version.

Not sure about something? Ask on [Discord](https://discord.com/invite/5kY2ZbVnZ8).
