// Subconjunto de la sintaxis de búsqueda de Obsidian que usan los grupos de color y el filtro
// de búsqueda del grafo: términos `path:`, `file:` y `tag:` (con comillas y `-` de negación).
// Términos separados por espacios se exigen todos; `OR` separa alternativas y pesa menos que el AND.
// Sin dependencia de vscode.

export type TermKind = 'path' | 'file' | 'tag'

export interface Term {
  kind: TermKind
  // `path` y `file` buscan texto contenido, sin distinguir mayúsculas; `tag` va en minúsculas y sin `#`.
  value: string
  negated: boolean
}

// Alternativas (OR) de listas de términos (AND). Nunca vacía ni con alternativas vacías.
export type SearchQuery = Term[][]

export interface SearchableNote {
  folder: string
  label: string
  tags?: string[]
}

export interface ParsedSearch {
  query: SearchQuery | null
  // Términos que no se entienden y se han ignorado.
  unsupported: string[]
}

const OR_KEYWORD = 'OR'
const NEGATION = '-'
const TOKEN = /\s*(?:(-?)(path|file|tag):(?:"([^"]*)"|(\S+))|(-?"[^"]*"|\S+))/y

type Token = { kind: 'or' } | { kind: 'term'; term: Term } | { kind: 'unsupported'; text: string }

function toTerm(negation: string, kind: TermKind, rawValue: string): Term | null {
  const value = kind === 'tag' ? rawValue.replace(/^#/, '').toLowerCase() : rawValue
  if (value === '') return null
  return { kind, value, negated: negation === NEGATION }
}

function tokenize(text: string): Token[] {
  const tokens: Token[] = []
  TOKEN.lastIndex = 0
  for (let match = TOKEN.exec(text); match !== null; match = TOKEN.exec(text)) {
    const [whole, negation, kind, quoted, bare, other] = match
    if (other === OR_KEYWORD) {
      tokens.push({ kind: 'or' })
      continue
    }
    const term = kind === undefined ? null : toTerm(negation, kind as TermKind, quoted ?? bare)
    tokens.push(term === null ? { kind: 'unsupported', text: whole.trim() } : { kind: 'term', term })
  }
  return tokens
}

export function parseSearch(text: string): ParsedSearch {
  const alternatives: Term[][] = [[]]
  const unsupported: string[] = []
  for (const token of tokenize(text)) {
    if (token.kind === 'or') alternatives.push([])
    else if (token.kind === 'term') alternatives[alternatives.length - 1].push(token.term)
    else unsupported.push(token.text)
  }
  const query = alternatives.filter((terms) => terms.length > 0)
  return { query: query.length === 0 ? null : query, unsupported }
}

export function notePath(note: SearchableNote): string {
  const name = `${note.label}.md`
  return note.folder === '' ? name : `${note.folder}/${name}`
}

function contains(text: string, wanted: string): boolean {
  return text.toLowerCase().includes(wanted.toLowerCase())
}

function hasTag(tags: string[], wanted: string): boolean {
  return tags.some((tag) => tag === wanted || tag.startsWith(`${wanted}/`))
}

function termHolds(term: Term, note: SearchableNote): boolean {
  if (term.kind === 'path') return contains(notePath(note), term.value)
  if (term.kind === 'file') return contains(`${note.label}.md`, term.value)
  return hasTag(note.tags ?? [], term.value)
}

export function matchesSearch(query: SearchQuery, note: SearchableNote): boolean {
  return query.some((terms) => terms.every((term) => termHolds(term, note) !== term.negated))
}

export function searchUsesTags(query: SearchQuery | null | undefined): boolean {
  return query?.some((terms) => terms.some((term) => term.kind === 'tag')) ?? false
}
