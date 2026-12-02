// Dibujo del grafo en un canvas 2D: aristas, nodos y etiquetas sin solapes.

import { placeLabels, type LabelRequest } from './labels'
import type { Adjacency, Simulation } from './layout'

const DIM_ALPHA = 0.15
const OUTSIDE_FILL_ALPHA = 0.35
const OUTSIDE_STROKE_ALPHA = 0.5
const MIN_SCREEN_RADIUS = 1.5
const CULL_MARGIN = 40
const GHOST_DASH = [3, 2]
const LABEL_FONT_SIZE = 11
const LABEL_HALO_WIDTH = 3
const MAX_LABELS = 150
// Por debajo del zoom `labelZoom` solo se etiquetan los nodos prioritarios y los HUB_LABELS de más grado.
const HUB_LABELS = 12
const HIGHLIGHT_EDGE_ALPHA = 0.8

export interface Theme {
  foreground: string
  accent: string
  node: string
  edge: string
  background: string
  fontFamily: string
}

export interface View {
  x: number
  y: number
  zoom: number
}

export interface SceneNode {
  label: string
  ghost: boolean
  outside: boolean
}

export interface Scene {
  sim: Simulation
  nodes: SceneNode[]
  radii: number[]
  adjacency: Adjacency
  // Nodos por grado descendente: el orden de reparto de etiquetas entre los no prioritarios.
  byDegree: number[]
  center: number
  hovered: number
  // Nodos sin atenuar mientras hay hover o búsqueda; null si nada se atenúa.
  lit: Uint8Array | null
  // Coincidencias de la búsqueda; null sin búsqueda.
  matches: Uint8Array | null
  // Color CSS de cada nodo; '' = el color por defecto del tema.
  colors: string[]
  edgeOpacity: number
  // Multiplicador del grosor de las aristas.
  lineWidth: number
  labelZoom: number
  view: View
  width: number
  height: number
  pixelRatio: number
  theme: Theme
}

const labelWidths = new Map<string, number>()

export function forgetLabelWidths(): void {
  labelWidths.clear()
}

export function screenRadius(radius: number, zoom: number): number {
  return Math.max(radius, MIN_SCREEN_RADIUS / zoom)
}

export function drawScene(context: CanvasRenderingContext2D, scene: Scene): void {
  const { view, pixelRatio } = scene
  context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0)
  context.clearRect(0, 0, scene.width, scene.height)
  context.save()
  context.translate(view.x, view.y)
  context.scale(view.zoom, view.zoom)
  drawEdges(context, scene)
  drawNodes(context, scene)
  context.restore()
  drawLabels(context, scene)
}

function isVisible(scene: Scene, x: number, y: number): boolean {
  const { view } = scene
  const screenX = x * view.zoom + view.x
  const screenY = y * view.zoom + view.y
  return (
    screenX > -CULL_MARGIN &&
    screenY > -CULL_MARGIN &&
    screenX < scene.width + CULL_MARGIN &&
    screenY < scene.height + CULL_MARGIN
  )
}

// Con hover se resaltan las aristas del nodo; con búsqueda, las que tocan una coincidencia;
// con un grupo enfocado, las que quedan dentro de él.
function isEdgeHighlighted(scene: Scene, from: number, to: number): boolean {
  if (scene.hovered >= 0) return from === scene.hovered || to === scene.hovered
  if (scene.matches !== null) return scene.matches[from] === 1 || scene.matches[to] === 1
  if (scene.lit !== null) return scene.lit[from] === 1 && scene.lit[to] === 1
  return false
}

function drawEdges(context: CanvasRenderingContext2D, scene: Scene): void {
  const { sim, theme } = scene
  const filtering = scene.lit !== null
  const passes = [
    { highlighted: false, alpha: filtering ? scene.edgeOpacity * DIM_ALPHA : scene.edgeOpacity, color: theme.edge },
    { highlighted: true, alpha: HIGHLIGHT_EDGE_ALPHA, color: theme.foreground },
  ]
  context.lineWidth = scene.lineWidth / scene.view.zoom
  for (const pass of passes) {
    context.globalAlpha = pass.alpha
    context.strokeStyle = pass.color
    context.beginPath()
    for (let edge = 0; edge < sim.edgeFrom.length; edge++) {
      const from = sim.edgeFrom[edge]
      const to = sim.edgeTo[edge]
      if (isEdgeHighlighted(scene, from, to) !== pass.highlighted) continue
      if (!isVisible(scene, sim.x[from], sim.y[from]) && !isVisible(scene, sim.x[to], sim.y[to])) continue
      context.moveTo(sim.x[from], sim.y[from])
      context.lineTo(sim.x[to], sim.y[to])
    }
    context.stroke()
  }
  context.globalAlpha = 1
}

function drawNodes(context: CanvasRenderingContext2D, scene: Scene): void {
  const { sim, theme } = scene
  const dimmedAlpha = scene.lit === null ? 1 : DIM_ALPHA
  for (let index = 0; index < sim.count; index++) {
    if (!isVisible(scene, sim.x[index], sim.y[index])) continue
    const node = scene.nodes[index]
    const isLit = scene.lit === null || scene.lit[index] === 1
    const isCenter = index === scene.center
    const isMatch = scene.matches !== null && scene.matches[index] === 1
    const radius = screenRadius(scene.radii[index], scene.view.zoom)
    const baseAlpha = isLit ? 1 : dimmedAlpha

    context.beginPath()
    context.arc(sim.x[index], sim.y[index], radius, 0, Math.PI * 2)
    if (node.ghost) {
      context.globalAlpha = baseAlpha
      context.setLineDash(GHOST_DASH)
      context.strokeStyle = theme.node
      context.lineWidth = 1.2
      context.stroke()
      context.setLineDash([])
    } else {
      const fill = isCenter ? theme.accent : scene.colors[index] || theme.node
      const stroke = isCenter ? theme.accent : theme.foreground
      context.globalAlpha = baseAlpha * (node.outside ? OUTSIDE_FILL_ALPHA : 1)
      context.fillStyle = fill
      context.fill()
      context.globalAlpha = baseAlpha * (node.outside ? OUTSIDE_STROKE_ALPHA : 1)
      context.strokeStyle = isMatch ? theme.accent : stroke
      context.lineWidth = isMatch ? 2.5 : 0.5
      context.stroke()
    }
    if (isMatch && node.ghost) {
      context.globalAlpha = baseAlpha
      context.strokeStyle = theme.accent
      context.lineWidth = 2.5
      context.stroke()
    }
  }
  context.globalAlpha = 1
}

// Orden de prioridad: el nodo bajo el puntero, sus vecinos, el centro, las coincidencias y el resto por grado.
function labelPriority(scene: Scene): number[] {
  const order: number[] = []
  const listed = new Uint8Array(scene.sim.count)
  const add = (node: number) => {
    if (node < 0 || listed[node]) return
    listed[node] = 1
    order.push(node)
  }
  const { adjacency, hovered } = scene
  add(hovered)
  if (hovered >= 0) {
    for (let slot = adjacency.offsets[hovered]; slot < adjacency.offsets[hovered + 1]; slot++) {
      add(adjacency.targets[slot])
    }
  }
  add(scene.center)
  if (scene.matches !== null) {
    for (const node of scene.byDegree) {
      if (scene.matches[node]) add(node)
    }
  }
  const rest = scene.view.zoom >= scene.labelZoom ? scene.byDegree : scene.byDegree.slice(0, HUB_LABELS)
  rest.forEach(add)
  return order
}

function labelRequests(context: CanvasRenderingContext2D, scene: Scene): LabelRequest[] {
  const { sim, view } = scene
  const requests: LabelRequest[] = []
  for (const node of labelPriority(scene)) {
    const screenX = sim.x[node] * view.zoom + view.x
    const screenY = sim.y[node] * view.zoom + view.y
    if (screenX < 0 || screenY < 0 || screenX > scene.width || screenY > scene.height) continue
    const text = scene.nodes[node].label
    requests.push({
      node,
      x: screenX,
      y: screenY,
      radius: screenRadius(scene.radii[node], view.zoom) * view.zoom,
      width: labelWidth(context, text),
      height: LABEL_FONT_SIZE,
    })
  }
  return requests
}

function labelWidth(context: CanvasRenderingContext2D, text: string): number {
  let width = labelWidths.get(text)
  if (width === undefined) {
    width = context.measureText(text).width
    labelWidths.set(text, width)
  }
  return width
}

function drawLabels(context: CanvasRenderingContext2D, scene: Scene): void {
  context.font = `${LABEL_FONT_SIZE}px ${scene.theme.fontFamily}`
  context.textBaseline = 'top'
  context.textAlign = 'left'
  context.lineJoin = 'round'
  context.lineWidth = LABEL_HALO_WIDTH
  context.strokeStyle = scene.theme.background
  context.fillStyle = scene.theme.foreground
  const labels = placeLabels(labelRequests(context, scene), MAX_LABELS)
  for (const label of labels) {
    const isLit = scene.lit === null || scene.lit[label.node] === 1
    context.globalAlpha = isLit ? 1 : DIM_ALPHA
    const text = scene.nodes[label.node].label
    context.strokeText(text, label.left, label.top)
    context.fillText(text, label.left, label.top)
  }
  context.globalAlpha = 1
}
