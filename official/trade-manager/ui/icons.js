/** One of SGI's icons, from its own stylesheet. */
export function icon(name) {
  const element = document.createElement('i')
  element.className = `sgi-icon-${name}`
  return element
}
