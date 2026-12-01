// Extrae los enlaces de una nota Markdown: wikilinks (`[[nota]]`, `[[nota|alias]]`,
// `[[nota#seccion]]`, `![[nota]]`) y enlaces Markdown a ficheros `.md`.
// El código (cercado e inline) se ignora, como hace Obsidian.

const NOTE_EXT = '.md'

const ATTACHMENT_EXTENSIONS = new Set([
  'png', 'jpg', 'jpeg', 'gif', 'svg', 'webp', 'bmp', 'pdf', 'mp3', 'wav', 'ogg', 'mp4', 'webm', 'mov', 'canvas',
])

export type LinkTarget =
  | { kind: 'wiki'; name: string }
  | { kind: 'relative'; path: string }

export function extractLinks(text: string): LinkTarget[] {
  const links: LinkTarget[] = []
  let inFence = false
  for (const line of text.split(/\r?\n/)) {
    if (isFence(line)) {
      inFence = !inFence
      continue
    }
    if (inFence) continue
    const visible = stripInlineCode(line)
    collectWikilinks(visible, links)
    collectMarkdownLinks(visible, links)
  }
  return links
}

function isFence(line: string): boolean {
  const trimmed = line.trimStart()
  return trimmed.startsWith('```') || trimmed.startsWith('~~~')
}

function stripInlineCode(line: string): string {
  let visible = ''
  let inCode = false
  for (const character of line) {
    if (character === '`') inCode = !inCode
    else if (!inCode) visible += character
  }
  return visible
}

function collectWikilinks(line: string, links: LinkTarget[]): void {
  let rest = line
  for (;;) {
    const start = rest.indexOf('[[')
    if (start === -1) return
    const afterOpen = rest.slice(start + 2)
    const end = afterOpen.indexOf(']]')
    if (end === -1) return
    const name = wikiName(afterOpen.slice(0, end))
    if (name !== null) links.push({ kind: 'wiki', name })
    rest = afterOpen.slice(end + 2)
  }
}

// `nota|alias`, `nota#seccion` y `nota^bloque` nombran todos `nota`.
function wikiName(inner: string): string | null {
  const beforeAlias = inner.split('|')[0].replace(/\\+$/, '')
  const beforeSection = beforeAlias.split(/[#^]/)[0]
  let name = beforeSection.trim()
  if (name.endsWith(NOTE_EXT)) name = name.slice(0, -NOTE_EXT.length)
  if (name === '' || hasAttachmentExtension(name)) return null
  return name
}

function hasAttachmentExtension(name: string): boolean {
  const dot = name.lastIndexOf('.')
  if (dot === -1) return false
  return ATTACHMENT_EXTENSIONS.has(name.slice(dot + 1).toLowerCase())
}

function collectMarkdownLinks(line: string, links: LinkTarget[]): void {
  let rest = line
  for (;;) {
    const start = rest.indexOf('](')
    if (start === -1) return
    const afterOpen = rest.slice(start + 2)
    const { destination, consumed } = splitDestination(afterOpen)
    const path = markdownNotePath(destination)
    if (path !== null) links.push({ kind: 'relative', path })
    rest = afterOpen.slice(consumed)
  }
}

// Un destino `<...>` puede llevar espacios; si no, acaba en el primer espacio o `)`.
function splitDestination(text: string): { destination: string; consumed: number } {
  if (text.startsWith('<')) {
    const end = text.indexOf('>', 1)
    if (end === -1) return { destination: '', consumed: text.length }
    return { destination: text.slice(1, end), consumed: end + 1 }
  }
  const end = text.search(/[) \t]/)
  const stop = end === -1 ? text.length : end
  return { destination: text.slice(0, stop), consumed: stop }
}

function markdownNotePath(destination: string): string | null {
  if (destination.includes('://') || destination.startsWith('mailto:')) return null
  const beforeSection = destination.split(/[#?]/)[0]
  const path = percentDecode(beforeSection)
  return path.toLowerCase().endsWith(NOTE_EXT) ? path : null
}

function percentDecode(text: string): string {
  const bytes = new TextEncoder().encode(text)
  const decoded: number[] = []
  let index = 0
  while (index < bytes.length) {
    const hex = String.fromCharCode(...bytes.slice(index + 1, index + 3))
    const isEscape = bytes[index] === 0x25 && /^[0-9a-fA-F]{2}$/.test(hex)
    if (isEscape) {
      decoded.push(parseInt(hex, 16))
      index += 3
    } else {
      decoded.push(bytes[index])
      index += 1
    }
  }
  return new TextDecoder().decode(Uint8Array.from(decoded))
}

// Une la carpeta de una nota (relativa al vault) con una ruta relativa de enlace,
// resolviendo `.` y `..`. `null` si la ruta sale del vault.
export function joinRelative(folder: string, relative: string): string | null {
  const parts = folder.split('/').filter((part) => part !== '')
  for (const part of relative.split('/')) {
    if (part === '' || part === '.') continue
    if (part === '..') {
      if (parts.length === 0) return null
      parts.pop()
    } else {
      parts.push(part)
    }
  }
  return parts.join('/')
}
