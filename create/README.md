# create-sgi-plugin

Starts a plugin for [Steam Game Idler](https://steamgameidler.com) (SGI).

```bash
npm create sgi-plugin@latest
```

It asks a few short questions, such as its name and what you want to build it with (JavaScript, React or Vue), then makes a folder with a small working plugin. In an empty folder, it offers to use that one. Your editor can suggest everything SGI offers right away.

You can also answer up front:

```bash
npm create sgi-plugin@latest "My Plugin" react
```

## Updating the Types

SGI's types describe everything a plugin can do. To get the newest ones, run this in your plugin's folder:

```bash
npm create sgi-plugin@latest types
```

It works in a plugin you started without this tool too.

## What's Next

The [quick start](https://steamgameidler.com/docs/plugins/quick-start) shows how to load your plugin in SGI and change it.
