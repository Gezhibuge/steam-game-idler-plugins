// Shows your plugin in the language SGI is set to. Each language has a file in locales/, and anything
// that isn't in it stays in English. For another one, copy de.js, translate it and add it here.
//
// They're .js files because a plugin's pages can't load .json files by themselves.
import de from './locales/de.js'

const languages = { de }

/** t('{count} hours', { count: 5 }) */
export function t(text, values = {}) {
  const translated = languages[sgi.language.split('-')[0]]?.[text] ?? text
  return translated.replace(/\{(\w+)\}/g, (all, name) => values[name] ?? all)
}
