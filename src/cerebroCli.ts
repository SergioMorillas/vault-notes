// Contrato con el CLI `cerebro`: argumentos, parseo del JSON y nombre del fichero
// de inbox. Lógica pura, sin procesos.

import * as path from 'path'

export const INBOX_DIR = 'inbox'

export interface SearchHit {
  ruta: string
  titulo: string
  fragmento: string
}

export interface Pendiente {
  nombre: string
  fecha: string
  origen: string
}

export interface AddOutcome {
  estado: string
  nota: string
  fuente?: string
}

export const addUrlArgs = (url: string): string[] => ['add', url, '--json']

export const addTextArgs = (textFile: string, url: string): string[] => [
  'add', '--texto', textFile, '--url', url, '--json',
]

export const searchArgs = (query: string): string[] => ['buscar', query, '--json']

export const pendientesArgs = (): string[] => ['pendientes', '--json']

export const approveArgs = (nombre: string, aliases: string[]): string[] => ['aprobar', nombre, ...aliases]

export const rejectArgs = (nombre: string): string[] => ['rechazar', nombre]

export const reindexArgs = (): string[] => ['reindex']

// Alias separados por comas, sin espacios sobrantes ni vacíos.
export function splitAliases(raw: string): string[] {
  return raw.split(',').map((alias) => alias.trim()).filter((alias) => alias !== '')
}

export function isDuplicate(outcome: AddOutcome): boolean {
  return outcome.estado === 'duplicada'
}

export function parseAdd(json: string): AddOutcome {
  const value = parseObject(json)
  const outcome: AddOutcome = { estado: requiredText(value, 'estado'), nota: requiredText(value, 'nota') }
  const fuente = optionalText(value, 'fuente')
  if (fuente !== undefined) outcome.fuente = fuente
  return outcome
}

export function parseSearch(json: string): SearchHit[] {
  return parseArray(json).map((item) => {
    const ruta = requiredText(item, 'ruta')
    return {
      ruta,
      titulo: optionalText(item, 'titulo') ?? ruta,
      fragmento: optionalText(item, 'fragmento') ?? '',
    }
  })
}

export function parsePendientes(json: string): Pendiente[] {
  return parseArray(json).map((item) => ({
    nombre: requiredText(item, 'nombre'),
    fecha: optionalText(item, 'fecha') ?? '',
    origen: optionalText(item, 'origen') ?? '',
  }))
}

// La línea que el CLI escribe en stderr al fallar, sin espacios alrededor.
export function errorLine(stderr: string): string {
  const lines = stderr.split(/\r?\n/).map((line) => line.trim())
  return lines.find((line) => line !== '') ?? 'no error output'
}

// AAAA-MM-DD-HHMMSS.txt en UTC.
export function inboxFilename(epochSeconds: number): string {
  const iso = new Date(epochSeconds * 1000).toISOString()
  const [date, time] = iso.slice(0, 19).split('T')
  return `${date}-${time.replace(/:/g, '')}.txt`
}

export function inboxPath(vault: string, epochSeconds: number): string {
  return path.join(vault, INBOX_DIR, inboxFilename(epochSeconds))
}

// Nota relativa al vault que devuelve el CLI; se rechaza si se sale del vault.
export function vaultNotePath(vault: string, relative: string): string | null {
  const cleaned = relative.replace(/^(\.\/)+/, '')
  if (cleaned === '' || cleaned.includes('..')) return null
  if (path.isAbsolute(cleaned)) {
    return cleaned.startsWith(`${vault}${path.sep}`) ? cleaned : null
  }
  return path.join(vault, cleaned)
}

type JsonObject = Record<string, unknown>

function parseJson(json: string): unknown {
  try {
    return JSON.parse(json)
  } catch (error) {
    throw new Error(`cerebro: invalid JSON: ${(error as Error).message}`)
  }
}

function parseObject(json: string): JsonObject {
  const value = parseJson(json)
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error('cerebro: expected a JSON object')
  }
  return value as JsonObject
}

function parseArray(json: string): JsonObject[] {
  const value = parseJson(json)
  if (!Array.isArray(value)) throw new Error('cerebro: expected a JSON array')
  return value as JsonObject[]
}

function optionalText(value: JsonObject, key: string): string | undefined {
  const field = value[key]
  return typeof field === 'string' ? field : undefined
}

function requiredText(value: JsonObject, key: string): string {
  const field = optionalText(value, key)
  if (field === undefined) throw new Error(`cerebro: response without ${key}`)
  return field
}
