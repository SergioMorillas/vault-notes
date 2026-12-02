// Etiquetas de una nota como Obsidian: `tags:` del frontmatter y `#etiqueta` en el texto.
// Devuelve nombres en minúsculas y sin `#`; el código (cercado e inline) se ignora.

const FRONTMATTER_FENCE = '---'
const TAG_KEY = /^tags?\s*:\s*(.*)$/i
const LIST_ITEM = /^\s*-\s+(.*)$/
// `#` tras inicio o espacio; con al menos una letra (así `#1` y los encabezados `# x` no cuentan).
const INLINE_TAG = /(?:^|\s)#([\p{L}\p{N}_/-]*\p{L}[\p{L}\p{N}_/-]*)/gu

export function extractTags(text: string): string[] {
  const tags = new Set<string>()
  const lines = text.split(/\r?\n/)
  const bodyStart = readFrontmatter(lines, tags)
  let inFence = false
  for (const line of lines.slice(bodyStart)) {
    const trimmed = line.trimStart()
    if (trimmed.startsWith('```') || trimmed.startsWith('~~~')) {
      inFence = !inFence
      continue
    }
    if (inFence) continue
    for (const match of stripInlineCode(line).matchAll(INLINE_TAG)) tags.add(match[1].toLowerCase())
  }
  return [...tags]
}

function stripInlineCode(line: string): string {
  return line.replace(/`[^`]*`/g, ' ')
}

// Añade las etiquetas del frontmatter y devuelve la línea donde empieza el cuerpo.
function readFrontmatter(lines: string[], tags: Set<string>): number {
  if (lines[0]?.trim() !== FRONTMATTER_FENCE) return 0
  const end = lines.findIndex((line, position) => position > 0 && line.trim() === FRONTMATTER_FENCE)
  if (end === -1) return 0
  let listing = false
  for (const line of lines.slice(1, end)) {
    const key = TAG_KEY.exec(line)
    if (key !== null) {
      listing = key[1].trim() === ''
      addListed(key[1], tags)
      continue
    }
    const item = LIST_ITEM.exec(line)
    if (listing && item !== null) addListed(item[1], tags)
    else if (!/^\s/.test(line)) listing = false
  }
  return end + 1
}

// Acepta `a, b`, `[a, b]` y `#a #b`.
function addListed(value: string, tags: Set<string>): void {
  const names = value.replace(/[[\]"']/g, '').split(/[,\s]+/)
  for (const name of names) {
    const clean = name.replace(/^#/, '').toLowerCase()
    if (clean !== '') tags.add(clean)
  }
}
