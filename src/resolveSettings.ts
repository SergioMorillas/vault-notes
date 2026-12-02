// Ajustes efectivos del grafo. Prioridad: valor puesto a mano en VS Code > `.obsidian/graph.json` > por defecto.

import { NUMERIC_KEYS, NUMERIC_SETTINGS, sanitizeSettings, type GraphSettings, type SettingKey } from './graphSettings'
import type { ObsidianGraph } from './obsidianGraph'

export const LINE_WIDTH = { min: 0.5, max: 3, fallback: 1 }

// Claves con valor explícito en el usuario o el workspace; el resto no aparece.
export type ExplicitSettings = Partial<Record<SettingKey, unknown>>

export interface ResolvedSettings {
  settings: GraphSettings
  groupsFromObsidian: boolean
  lineWidth: number
  showOrphans: boolean
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max)
}

export function resolveSettings(explicit: ExplicitSettings, obsidian: ObsidianGraph | null): ResolvedSettings {
  const settings = sanitizeSettings(explicit)
  let groupsFromObsidian = false
  if (obsidian !== null) {
    for (const key of NUMERIC_KEYS) {
      const imported = obsidian.forces[key]
      if (explicit[key] !== undefined || imported === undefined) continue
      const range = NUMERIC_SETTINGS[key]
      settings[key] = clamp(imported, range.min, range.max)
    }
    if (explicit.colorBy === undefined && obsidian.groups.length > 0) {
      settings.colorBy = 'rules'
      settings.groups = obsidian.groups
      groupsFromObsidian = true
    }
  }
  return {
    settings,
    groupsFromObsidian,
    lineWidth: clamp(obsidian?.lineWidth ?? LINE_WIDTH.fallback, LINE_WIDTH.min, LINE_WIDTH.max),
    showOrphans: obsidian?.showOrphans ?? true,
  }
}

export function usesTags(settings: GraphSettings): boolean {
  return settings.colorBy === 'rules' && settings.groups.some((rule) => rule.tag !== undefined)
}
