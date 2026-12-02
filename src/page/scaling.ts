// Parámetros efectivos del layout: base de cada ajuste × multiplicador del usuario × escala por tamaño del grafo.

import type { GraphSettings } from '../graphSettings'

export const BASE_REPULSION = 900
export const BASE_LINK_DISTANCE = 60
export const BASE_GRAVITY = 0.012
// Hasta este número de nodos la escala vale 1.
export const FULL_SCALE_NODES = 100
// Por encima, los enlaces se alargan 0.5 por cada década de nodos: 1200 → ×1.5, 5000 → ×1.85.
const LINK_DISTANCE_PER_DECADE = 0.5
export const BIG_GRAPH_NODES = 300
export const BIG_GRAPH_EDGE_FADE = 0.35

export interface LayoutParams {
  repulsion: number
  linkDistance: number
  gravity: number
}

export function repulsionScale(count: number): number {
  return Math.max(1, count / FULL_SCALE_NODES)
}

export function linkDistanceScale(count: number): number {
  if (count <= FULL_SCALE_NODES) return 1
  return 1 + LINK_DISTANCE_PER_DECADE * Math.log10(count / FULL_SCALE_NODES)
}

export function layoutParams(count: number, settings: GraphSettings): LayoutParams {
  return {
    repulsion: BASE_REPULSION * repulsionScale(count) * settings.repulsion,
    linkDistance: BASE_LINK_DISTANCE * linkDistanceScale(count) * settings.linkDistance,
    gravity: BASE_GRAVITY * settings.gravity,
  }
}

export function edgeOpacity(count: number, settings: GraphSettings): number {
  return settings.linkOpacity * (count > BIG_GRAPH_NODES ? BIG_GRAPH_EDGE_FADE : 1)
}
