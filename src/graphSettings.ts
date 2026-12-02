// Ajustes del grafo: valores por defecto, rangos y validación. Sin dependencia de vscode
// porque lo usan la extensión (config y mensajes de la página) y la propia página.

export type ColorBy = 'folder' | 'rules' | 'none'

export interface GroupRule {
  folder?: string
  prefix?: string
  // Solo las reglas que salen de `.obsidian/graph.json`: nunca de los ajustes de VS Code.
  // `path` y `file` buscan texto contenido (como Obsidian); `label` es la consulta original.
  path?: string
  file?: string
  tag?: string
  label?: string
  color: string
}

export const COLOR_BY_VALUES: readonly ColorBy[] = ['folder', 'rules', 'none']
export const MAX_GROUP_RULES = 50
const MAX_RULE_TEXT_LENGTH = 200

export const NUMERIC_SETTINGS = {
  repulsion: { min: 0.2, max: 5, fallback: 1, step: 0.05 },
  linkDistance: { min: 0.3, max: 4, fallback: 1, step: 0.05 },
  gravity: { min: 0, max: 4, fallback: 1, step: 0.05 },
  nodeSize: { min: 0.4, max: 3, fallback: 1, step: 0.05 },
  linkOpacity: { min: 0.25, max: 1, fallback: 1, step: 0.05 },
  labelZoom: { min: 0.1, max: 4, fallback: 0.8, step: 0.05 },
} as const

export type NumericKey = keyof typeof NUMERIC_SETTINGS

export interface GraphSettings {
  colorBy: ColorBy
  groups: GroupRule[]
  repulsion: number
  linkDistance: number
  gravity: number
  nodeSize: number
  linkOpacity: number
  labelZoom: number
}

export type SettingKey = keyof GraphSettings

export const NUMERIC_KEYS = Object.keys(NUMERIC_SETTINGS) as NumericKey[]

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/
const THEME_TOKEN = /^[a-zA-Z]+(\.[a-zA-Z0-9]+)+$/

export function defaultSettings(): GraphSettings {
  return {
    colorBy: 'folder',
    groups: [],
    repulsion: NUMERIC_SETTINGS.repulsion.fallback,
    linkDistance: NUMERIC_SETTINGS.linkDistance.fallback,
    gravity: NUMERIC_SETTINGS.gravity.fallback,
    nodeSize: NUMERIC_SETTINGS.nodeSize.fallback,
    linkOpacity: NUMERIC_SETTINGS.linkOpacity.fallback,
    labelZoom: NUMERIC_SETTINGS.labelZoom.fallback,
  }
}

export function isValidColor(value: unknown): value is string {
  return typeof value === 'string' && (HEX_COLOR.test(value) || THEME_TOKEN.test(value))
}

export function isNumericSetting(key: SettingKey): key is NumericKey {
  return key in NUMERIC_SETTINGS
}

export function isSettingKey(value: unknown): value is SettingKey {
  return typeof value === 'string' && (value === 'colorBy' || value === 'groups' || value in NUMERIC_SETTINGS)
}

function isInRange(key: NumericKey, value: unknown): value is number {
  const range = NUMERIC_SETTINGS[key]
  return typeof value === 'number' && Number.isFinite(value) && value >= range.min && value <= range.max
}

function normalizeFolder(folder: string): string {
  return folder.trim().replace(/^\/+|\/+$/g, '')
}

// Una regla sin carpeta ni prefijo es válida (el editor la crea vacía) pero no casa con nada.
function normalizeRule(raw: unknown): GroupRule | null {
  if (typeof raw !== 'object' || raw === null) return null
  const { folder, prefix, color } = raw as Record<string, unknown>
  if (!isValidColor(color)) return null
  const rule: GroupRule = { color }
  for (const [name, text] of [['folder', folder], ['prefix', prefix]] as const) {
    if (text === undefined) continue
    if (typeof text !== 'string' || text.length > MAX_RULE_TEXT_LENGTH) return null
    const clean = name === 'folder' ? normalizeFolder(text) : text
    if (clean !== '') rule[name] = clean
  }
  return rule
}

function normalizeRules(raw: unknown, strict: boolean): GroupRule[] | null {
  if (!Array.isArray(raw) || raw.length > MAX_GROUP_RULES) return null
  const rules: GroupRule[] = []
  for (const entry of raw) {
    const rule = normalizeRule(entry)
    if (rule !== null) rules.push(rule)
    else if (strict) return null
  }
  return rules
}

export type Validation = { ok: true; value: unknown } | { ok: false }

// Lo que llega de la página no es de fiar: se rechaza lo que no encaja en vez de corregirlo.
export function validateUpdate(key: unknown, value: unknown): Validation {
  if (!isSettingKey(key)) return { ok: false }
  if (key === 'colorBy') {
    return COLOR_BY_VALUES.includes(value as ColorBy) ? { ok: true, value } : { ok: false }
  }
  if (key === 'groups') {
    const rules = normalizeRules(value, true)
    return rules === null ? { ok: false } : { ok: true, value: rules }
  }
  return isInRange(key, value) ? { ok: true, value } : { ok: false }
}

// Lo que viene de settings.json, escrito a mano: cada ajuste inválido vuelve a su valor por defecto.
export function sanitizeSettings(raw: Partial<Record<SettingKey, unknown>>): GraphSettings {
  const settings = defaultSettings()
  if (COLOR_BY_VALUES.includes(raw.colorBy as ColorBy)) settings.colorBy = raw.colorBy as ColorBy
  settings.groups = normalizeRules(raw.groups, false) ?? []
  for (const key of NUMERIC_KEYS) {
    const value = raw[key]
    if (typeof value !== 'number' || !Number.isFinite(value)) continue
    const range = NUMERIC_SETTINGS[key]
    settings[key] = Math.min(Math.max(value, range.min), range.max)
  }
  return settings
}

export function themeVariable(token: string): string {
  return `--vscode-${token.replace(/\./g, '-')}`
}
