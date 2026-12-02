// Reparto de las notas en grupos de color: por carpeta de primer nivel o por reglas del usuario.

import type { ColorBy, GroupRule } from '../graphSettings'

export const NO_GROUP = -1
const ROOT_FOLDER_NAME = '(root)'
const CHART_TOKENS = ['charts.blue', 'charts.orange', 'charts.green', 'charts.purple', 'charts.red', 'charts.yellow']
const DERIVED_COLORS = 12
const DERIVED_HUE_STEP = 137.5
const DERIVED_HUE_START = 20
const FNV_OFFSET = 2166136261
const FNV_PRIME = 16777619

export interface GroupNode {
  folder: string
  label: string
  ghost: boolean
  // En minúsculas y sin `#`; solo llegan a la página si alguna regla usa `tag`.
  tags?: string[]
}

export interface Group {
  name: string
  // `#rrggbb`, token de tema (`charts.blue`) o `hsl(...)`.
  color: string
  count: number
}

export interface Grouping {
  groupOf: Int32Array
  groups: Group[]
}

export const PALETTE: readonly string[] = [
  ...CHART_TOKENS,
  ...Array.from({ length: DERIVED_COLORS }, (_, slot) => {
    const hue = (DERIVED_HUE_START + slot * DERIVED_HUE_STEP) % 360
    return `hsl(${Math.round(hue)} 55% 62%)`
  }),
]

function hashName(name: string): number {
  let hash = FNV_OFFSET
  for (let position = 0; position < name.length; position++) {
    hash ^= name.charCodeAt(position)
    hash = Math.imul(hash, FNV_PRIME)
  }
  return hash >>> 0
}

// Cada carpeta parte de la casilla que le da su nombre; si está ocupada, la siguiente libre.
// Así el color de una carpeta casi no depende de qué otras haya en pantalla.
export function assignPalette(folderNames: string[]): Map<string, string> {
  const colors = new Map<string, string>()
  const taken = new Set<number>()
  for (const name of [...folderNames].sort()) {
    let slot = hashName(name) % PALETTE.length
    for (let tries = 0; taken.has(slot) && tries < PALETTE.length; tries++) {
      slot = (slot + 1) % PALETTE.length
    }
    taken.add(slot)
    colors.set(name, PALETTE[slot])
  }
  return colors
}

export function topFolder(folder: string): string {
  if (folder === '') return ROOT_FOLDER_NAME
  const slash = folder.indexOf('/')
  return slash === -1 ? folder : folder.slice(0, slash)
}

function isInsideFolder(folder: string, wanted: string): boolean {
  return folder === wanted || folder.startsWith(`${wanted}/`)
}

function hasTag(tags: string[], wanted: string): boolean {
  return tags.some((tag) => tag === wanted || tag.startsWith(`${wanted}/`))
}

function containsText(text: string, wanted: string): boolean {
  return text.toLowerCase().includes(wanted.toLowerCase())
}

// El editor deja campos vacíos mientras se escribe: cuentan como ausentes.
export function ruleMatches(rule: GroupRule, node: GroupNode): boolean {
  const { folder, prefix, path, file, tag } = rule
  if (!folder && !prefix && !path && !file && !tag) return false
  if (folder && !isInsideFolder(node.folder, folder)) return false
  if (prefix && !node.label.toLowerCase().startsWith(prefix.toLowerCase())) return false
  if (path && !containsText(`${node.folder}/${node.label}`, path)) return false
  if (file && !containsText(node.label, file)) return false
  if (tag && !hasTag(node.tags ?? [], tag)) return false
  return true
}

export function ruleName(rule: GroupRule): string {
  if (rule.label) return rule.label
  const parts: string[] = []
  if (rule.folder) parts.push(`${rule.folder}/`)
  if (rule.prefix) parts.push(`${rule.prefix}…`)
  return parts.length === 0 ? '(empty rule)' : parts.join(' ')
}

function firstMatchingRule(rules: GroupRule[], node: GroupNode): number {
  return rules.findIndex((rule) => ruleMatches(rule, node))
}

function folderGroups(nodes: GroupNode[], groupOf: Int32Array, skip: (node: number) => boolean): Group[] {
  const counts = new Map<string, number>()
  nodes.forEach((node, position) => {
    if (node.ghost || skip(position)) return
    const name = topFolder(node.folder)
    counts.set(name, (counts.get(name) ?? 0) + 1)
  })
  const colors = assignPalette([...counts.keys()])
  const ordered = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
  const groups = ordered.map(([name, count]) => ({ name, color: colors.get(name) as string, count }))
  const slotOf = new Map(ordered.map(([name], slot) => [name, slot]))
  nodes.forEach((node, position) => {
    if (node.ghost || skip(position)) return
    groupOf[position] = slotOf.get(topFolder(node.folder)) as number
  })
  return groups
}

export function assignGroups(nodes: GroupNode[], colorBy: ColorBy, rules: GroupRule[]): Grouping {
  const groupOf = new Int32Array(nodes.length).fill(NO_GROUP)
  if (colorBy === 'none') return { groupOf, groups: [] }
  if (colorBy === 'folder') return { groupOf, groups: folderGroups(nodes, groupOf, () => false) }

  const ruleGroups: Group[] = rules.map((rule) => ({ name: ruleName(rule), color: rule.color, count: 0 }))
  nodes.forEach((node, position) => {
    if (node.ghost) return
    const rule = firstMatchingRule(rules, node)
    if (rule === NO_GROUP) return
    groupOf[position] = rule
    ruleGroups[rule].count++
  })
  const unmatched = new Int32Array(nodes.length)
  const fallback = folderGroups(nodes, unmatched.fill(NO_GROUP), (position) => groupOf[position] !== NO_GROUP)
  unmatched.forEach((slot, position) => {
    if (slot !== NO_GROUP) groupOf[position] = rules.length + slot
  })
  return { groupOf, groups: [...ruleGroups, ...fallback] }
}
