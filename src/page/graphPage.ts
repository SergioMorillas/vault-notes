// Página del grafo (webview): estado, controles, interacción y bucle de layout.
// El layout corre en rodajas de tiempo y el bucle de animación se detiene al asentarse.

import type { PageMessage, PageNode } from '../graph'
import {
  NUMERIC_KEYS,
  defaultSettings,
  isNumericSetting,
  themeVariable,
  type GraphSettings,
  type SettingKey,
} from '../graphSettings'
import { NO_GROUP, assignGroups, type Grouping } from './groups'
import { HitGrid } from './hitGrid'
import { Legend } from './legend'
import {
  REHEAT_ALPHA,
  buildAdjacency,
  createSimulation,
  isSettled,
  reheat,
  runSlice,
  seedPositions,
  setCollisionRadii,
  setLayoutParams,
  type Adjacency,
  type Position,
  type Simulation,
} from './layout'
import { drawScene, forgetLabelWidths, screenRadius, type Scene, type Theme, type View } from './render'
import { layoutParams } from './scaling'
import { SettingsPanel } from './settingsPanel'

declare function acquireVsCodeApi(): { postMessage(message: unknown): void }

type PageInfo = PageMessage & { source?: string; sourceTitle?: string }

const WHOLE_VAULT = '*'
const MIN_RADIUS = 4
const RADIUS_PER_SQRT_DEGREE = 2.2
const MAX_RADIUS = 18
const MIN_ZOOM = 0.02
const MAX_ZOOM = 8
const MAX_FIT_ZOOM = 2
const ZOOM_STEP = 1.1
const CLICK_SLOP = 4
const FIT_MARGIN = 40
const WARMUP_BUDGET_MS = 40
const SLICE_BUDGET_MS = 10
const MAX_STEPS_PER_FRAME = 10
const FULL_HEAT_ALPHA = 1
const HIT_SLOP = 3
const MAX_HIT_SLOP = 10
const COLLISION_PADDING = 1.5
const SETTING_SAVE_DELAY_MS = 250
// Tras un cambio propio se ignora el eco de la configuración: llegaría con un valor ya viejo.
const ECHO_IGNORE_MS = 800
const FALLBACK_NODE_COLOR = ''
const TOOLTIP_OFFSET = 14

function element<T extends HTMLElement>(id: string): T {
  return document.getElementById(id) as T
}

const vscode = acquireVsCodeApi()
const canvas = element<HTMLCanvasElement>('canvas')
const context = canvas.getContext('2d') as CanvasRenderingContext2D
const stage = element<HTMLDivElement>('stage')
const tooltip = element<HTMLDivElement>('tooltip')
const modeSelect = element<HTMLSelectElement>('mode')
const depthSelect = element<HTMLSelectElement>('depth')
const folderSelect = element<HTMLSelectElement>('folder')
const pickFolderButton = element<HTMLButtonElement>('pickFolder')
const currentButton = element<HTMLButtonElement>('current')
const refreshButton = element<HTMLButtonElement>('refresh')
const fitButton = element<HTMLButtonElement>('fit')
const searchInput = element<HTMLInputElement>('search')
const sourceLabel = element<HTMLSpanElement>('source')
const info = element<HTMLSpanElement>('info')
const empty = element<HTMLDivElement>('empty')
const gearButton = element<HTMLButtonElement>('gear')

let settings: GraphSettings = defaultSettings()
let groupsFromObsidian = false
let lineWidth = 1
let grouping: Grouping = { groupOf: new Int32Array(0), groups: [] }
let nodeColors: string[] = []
let legendHover = NO_GROUP
let pinnedGroup = NO_GROUP
const colorCache = new Map<string, string>()
let nodes: PageNode[] = []
let simulation: Simulation = createSimulation([], [])
let adjacency: Adjacency = buildAdjacency(0, [])
let radii: number[] = []
let byDegree: number[] = []
let lowerLabels: string[] = []
let center = -1
let hovered = -1
let query = ''
let matches: Uint8Array | null = null
let lit: Uint8Array | null = null
const view: View = { x: 0, y: 0, zoom: 1 }
let theme: Theme = readTheme()
let width = 0
let height = 0
let pixelRatio = 1

// El layout sigue en marcha y hay un frame pendiente.
let layoutActive = false
let frameScheduled = false
let needsDraw = false
let hitGridStale = true
// Reencuadrar al asentarse el layout de la carga actual y al cambiar el tamaño del panel,
// salvo que el usuario ya haya movido la vista.
let fitOnSettle = false
let autoFit = true

type Drag =
  | { kind: 'pan'; lastX: number; lastY: number }
  | { kind: 'node'; node: number; startX: number; startY: number; moved: boolean }
let drag: Drag | null = null
const hitGrid = new HitGrid()
const legend = new Legend(element<HTMLDivElement>('legend'), {
  onHover: (group) => {
    legendHover = group
    updateLit()
    requestDraw()
  },
  onToggle: (group) => {
    pinnedGroup = pinnedGroup === group ? NO_GROUP : group
    updateLegend()
    updateLit()
    requestDraw()
  },
})
const settingsPanel = new SettingsPanel(element<HTMLDivElement>('settingsPanel'), settings, saveSetting)

function send(op: string, fields: object = {}): void {
  vscode.postMessage({ op, ...fields })
}

function readTheme(): Theme {
  const styles = getComputedStyle(document.documentElement)
  const read = (name: string) => styles.getPropertyValue(name).trim()
  return {
    foreground: read('--graph-fg'),
    accent: read('--graph-accent'),
    node: read('--graph-node'),
    edge: read('--graph-edge'),
    background: read('--graph-bg'),
    fontFamily: getComputedStyle(document.body).fontFamily,
  }
}

function nodeRadius(node: PageNode): number {
  const base = Math.min(MAX_RADIUS, MIN_RADIUS + RADIUS_PER_SQRT_DEGREE * Math.sqrt(node.degree))
  return base * settings.nodeSize
}

function hitGridCellSize(): number {
  return 2 * (MAX_RADIUS * settings.nodeSize + MAX_HIT_SLOP)
}

function updateRadii(): void {
  radii = nodes.map(nodeRadius)
  setCollisionRadii(simulation, radii.map((radius) => radius + COLLISION_PADDING))
  hitGridStale = true
}

// ---- colores y leyenda ----

function resolveColor(spec: string): string {
  const cached = colorCache.get(spec)
  if (cached !== undefined) return cached
  const isToken = !spec.startsWith('#') && !spec.startsWith('hsl')
  const value = isToken ? getComputedStyle(document.documentElement).getPropertyValue(themeVariable(spec)).trim() : spec
  const color = value === '' ? FALLBACK_NODE_COLOR : value
  colorCache.set(spec, color)
  return color
}

function regroup(): void {
  grouping = assignGroups(nodes, settings.colorBy, settings.groups)
  if (pinnedGroup >= grouping.groups.length) pinnedGroup = NO_GROUP
  recolor()
}

function recolor(): void {
  const groupColors = grouping.groups.map((group) => resolveColor(group.color))
  nodeColors = Array.from(grouping.groupOf, (group) => (group === NO_GROUP ? FALLBACK_NODE_COLOR : groupColors[group]))
  updateLegend()
  updateLit()
  requestDraw()
}

function updateLegend(): void {
  const entries = grouping.groups
    .map((group, index) => ({ group: index, name: group.name, color: resolveColor(group.color), count: group.count }))
    .filter((entry) => entry.count > 0)
  legend.update(entries, pinnedGroup)
}

function activeGroup(): number {
  return legendHover !== NO_GROUP ? legendHover : pinnedGroup
}

// ---- ajustes ----

const pendingSaves = new Map<SettingKey, number>()
let ignoreEchoUntil = 0

function saveSetting(key: SettingKey, value: unknown): void {
  settings = { ...settings, [key]: value }
  ignoreEchoUntil = Date.now() + ECHO_IGNORE_MS
  applySettings(key)
  window.clearTimeout(pendingSaves.get(key))
  const timer = window.setTimeout(() => {
    pendingSaves.delete(key)
    ignoreEchoUntil = Date.now() + ECHO_IGNORE_MS
    send('setting', { key, value })
  }, SETTING_SAVE_DELAY_MS)
  pendingSaves.set(key, timer)
}

interface SettingsMessage {
  op: 'settings'
  settings: GraphSettings
  groupsFromObsidian: boolean
  lineWidth: number
}

function receiveSettings(message: SettingsMessage): void {
  if (pendingSaves.size > 0 || Date.now() < ignoreEchoUntil) return
  const changed = changedKeys(settings, message.settings)
  const lineWidthChanged = lineWidth !== message.lineWidth
  settings = message.settings
  groupsFromObsidian = message.groupsFromObsidian
  lineWidth = message.lineWidth
  settingsPanel.show(settings, groupsFromObsidian)
  for (const key of changed) applySettings(key)
  if (lineWidthChanged) requestDraw()
}

function changedKeys(before: GraphSettings, after: GraphSettings): SettingKey[] {
  const keys: SettingKey[] = ['colorBy', 'groups', ...NUMERIC_KEYS]
  return keys.filter((key) => JSON.stringify(before[key]) !== JSON.stringify(after[key]))
}

function applySettings(key: SettingKey): void {
  if (key === 'colorBy' || key === 'groups') {
    regroup()
    return
  }
  if (!isNumericSetting(key)) return
  if (key === 'linkOpacity' || key === 'labelZoom') {
    requestDraw()
    return
  }
  if (key === 'nodeSize') updateRadii()
  setLayoutParams(simulation, layoutParams(nodes.length, settings))
  reheat(simulation, REHEAT_ALPHA)
  setLayoutActive(true)
  requestDraw()
}

// ---- datos ----

function loadGraph(message: PageInfo): void {
  const previous = previousPositions(message.nodes)
  nodes = message.nodes
  lowerLabels = nodes.map((node) => node.label.toLowerCase())
  adjacency = buildAdjacency(nodes.length, message.edges)
  byDegree = Array.from({ length: nodes.length }, (_, node) => node).sort((a, b) => nodes[b].degree - nodes[a].degree)
  center = message.center ?? -1
  const positions = seedPositions(nodes.length, adjacency, previous)
  simulation = createSimulation(positions, message.edges, layoutParams(nodes.length, settings))
  simulation.alpha = startingAlpha(previous)
  updateRadii()
  regroup()
  hovered = -1
  showControls(message)
  showInfo(message)
  updateMatches()
  hideTooltip()

  autoFit = true
  fitOnSettle = true
  runSlice(simulation, WARMUP_BUDGET_MS, Infinity)
  fitView()
  setLayoutActive(!isSettled(simulation))
  hitGridStale = true
  requestDraw()
}

function previousPositions(incoming: PageNode[]): Array<Position | undefined> {
  const byKey = new Map<string, Position>()
  nodes.forEach((node, index) => byKey.set(node.key, { x: simulation.x[index], y: simulation.y[index] }))
  return incoming.map((node) => byKey.get(node.key))
}

function startingAlpha(previous: Array<Position | undefined>): number {
  const known = previous.filter((position) => position !== undefined).length
  const newFraction = previous.length === 0 ? 1 : 1 - known / previous.length
  return REHEAT_ALPHA + (FULL_HEAT_ALPHA - REHEAT_ALPHA) * newFraction
}

function showControls(message: PageInfo): void {
  modeSelect.value = message.mode
  depthSelect.hidden = message.mode === 'global'
  folderSelect.hidden = message.mode !== 'global'
  pickFolderButton.hidden = message.mode !== 'folder'
  currentButton.hidden = message.mode !== 'local'
  depthSelect.value = String(message.depth)
  folderSelect.innerHTML = ''
  folderSelect.appendChild(new Option('Whole vault', WHOLE_VAULT))
  for (const folder of message.folders) {
    folderSelect.appendChild(new Option(folder === '' ? '(root only)' : folder, folder))
  }
  folderSelect.value = message.mode === 'global' && message.folder !== null ? message.folder : WHOLE_VAULT
  sourceLabel.textContent = message.source ?? ''
  sourceLabel.title = message.sourceTitle ?? ''
}

function showInfo(message: PageInfo): void {
  info.textContent = `${nodes.length} nodes · ${message.edges.length} links`
  info.className = ''
  empty.textContent = ''
  if (!message.notice) return
  info.className = 'warn'
  if (nodes.length === 0) empty.textContent = message.notice
  else info.textContent += ` · ${message.notice}`
}

// ---- hover y búsqueda ----

function setHovered(node: number): void {
  if (node === hovered) return
  hovered = node
  updateLit()
  requestDraw()
}

function updateMatches(): void {
  matches = null
  if (query !== '') {
    const found = new Uint8Array(nodes.length)
    lowerLabels.forEach((label, node) => {
      found[node] = label.includes(query) ? 1 : 0
    })
    matches = found
  }
  updateLit()
}

function updateLit(): void {
  lit = null
  if (hovered >= 0) {
    lit = new Uint8Array(nodes.length)
    lit[hovered] = 1
    for (let slot = adjacency.offsets[hovered]; slot < adjacency.offsets[hovered + 1]; slot++) {
      lit[adjacency.targets[slot]] = 1
    }
  } else if (matches !== null) {
    lit = matches
  } else if (activeGroup() !== NO_GROUP) {
    const group = activeGroup()
    lit = Uint8Array.from(grouping.groupOf, (member) => (member === group ? 1 : 0))
  }
}

// ---- bucle ----

function requestFrame(): void {
  if (frameScheduled) return
  frameScheduled = true
  requestAnimationFrame(onFrame)
}

function requestDraw(): void {
  needsDraw = true
  requestFrame()
}

function setLayoutActive(active: boolean): void {
  layoutActive = active
  stage.dataset.state = active ? 'settling' : 'settled'
  if (active) requestFrame()
}

function onFrame(): void {
  frameScheduled = false
  if (layoutActive) {
    runSlice(simulation, SLICE_BUDGET_MS, MAX_STEPS_PER_FRAME)
    hitGridStale = true
    needsDraw = true
    if (isSettled(simulation)) {
      setLayoutActive(false)
      if (fitOnSettle && autoFit) fitView()
      fitOnSettle = false
    }
  }
  if (needsDraw) draw()
  if (layoutActive) requestFrame()
}

function draw(): void {
  needsDraw = false
  drawScene(context, scene())
}

function scene(): Scene {
  return {
    sim: simulation,
    nodes,
    radii,
    adjacency,
    byDegree,
    center,
    hovered,
    lit,
    matches,
    colors: nodeColors,
    edgeOpacity: settings.linkOpacity,
    lineWidth,
    labelZoom: settings.labelZoom,
    view,
    width,
    height,
    pixelRatio,
    theme,
  }
}

// ---- vista ----

function fitView(): void {
  if (nodes.length === 0 || width === 0) return
  let minX = Infinity
  let maxX = -Infinity
  let minY = Infinity
  let maxY = -Infinity
  for (let node = 0; node < simulation.count; node++) {
    minX = Math.min(minX, simulation.x[node])
    maxX = Math.max(maxX, simulation.x[node])
    minY = Math.min(minY, simulation.y[node])
    maxY = Math.max(maxY, simulation.y[node])
  }
  const zoom = Math.min(
    (width - FIT_MARGIN * 2) / Math.max(maxX - minX, 1),
    (height - FIT_MARGIN * 2) / Math.max(maxY - minY, 1),
    MAX_FIT_ZOOM,
  )
  view.zoom = clamp(zoom, MIN_ZOOM, MAX_ZOOM)
  view.x = width / 2 - ((minX + maxX) / 2) * view.zoom
  view.y = height / 2 - ((minY + maxY) / 2) * view.zoom
  requestDraw()
}

function zoomAt(screenX: number, screenY: number, factor: number): void {
  const next = clamp(view.zoom * factor, MIN_ZOOM, MAX_ZOOM)
  const ratio = next / view.zoom
  view.x = screenX - (screenX - view.x) * ratio
  view.y = screenY - (screenY - view.y) * ratio
  view.zoom = next
  userMovedView()
}

function userMovedView(): void {
  autoFit = false
  fitOnSettle = false
  hideTooltip()
  requestDraw()
}

function resizeCanvas(): void {
  const box = stage.getBoundingClientRect()
  width = box.width
  height = box.height
  pixelRatio = window.devicePixelRatio || 1
  canvas.width = Math.round(width * pixelRatio)
  canvas.height = Math.round(height * pixelRatio)
  if (autoFit) fitView()
  requestDraw()
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max)
}

// ---- punteros ----

function pointerPosition(event: PointerEvent | WheelEvent): { x: number; y: number } {
  const box = canvas.getBoundingClientRect()
  return { x: event.clientX - box.left, y: event.clientY - box.top }
}

function nodeAt(screenX: number, screenY: number): number {
  if (hitGridStale) {
    hitGrid.rebuild(simulation.x, simulation.y, simulation.count, hitGridCellSize())
    hitGridStale = false
  }
  const worldX = (screenX - view.x) / view.zoom
  const worldY = (screenY - view.y) / view.zoom
  const slack = Math.min(HIT_SLOP / view.zoom, MAX_HIT_SLOP)
  return hitGrid.find(worldX, worldY, simulation.x, simulation.y, (node) => screenRadius(radii[node], view.zoom) + slack)
}

function tooltipText(node: PageNode): string {
  if (node.ghost) return `${node.label} (does not exist)`
  return node.folder ? `${node.folder}/${node.label}` : node.label
}

function showTooltip(node: number, screenX: number, screenY: number): void {
  tooltip.textContent = tooltipText(nodes[node])
  tooltip.hidden = false
  const left = Math.min(screenX + TOOLTIP_OFFSET, width - tooltip.offsetWidth - 4)
  tooltip.style.transform = `translate(${Math.max(left, 4)}px, ${screenY + TOOLTIP_OFFSET}px)`
}

function hideTooltip(): void {
  tooltip.hidden = true
}

function hover(screenX: number, screenY: number): void {
  const node = nodeAt(screenX, screenY)
  setHovered(node)
  canvas.style.cursor = node < 0 ? '' : nodes[node].ghost ? 'default' : 'pointer'
  if (node < 0) hideTooltip()
  else showTooltip(node, screenX, screenY)
}

function dragNode(state: Extract<Drag, { kind: 'node' }>, event: PointerEvent): void {
  const travelled = Math.hypot(event.clientX - state.startX, event.clientY - state.startY)
  if (travelled > CLICK_SLOP) state.moved = true
  if (!state.moved) return
  const position = pointerPosition(event)
  simulation.x[state.node] = (position.x - view.x) / view.zoom
  simulation.y[state.node] = (position.y - view.y) / view.zoom
  hitGridStale = true
  reheat(simulation, REHEAT_ALPHA)
  if (!layoutActive) setLayoutActive(true)
  requestDraw()
}

function panView(state: Extract<Drag, { kind: 'pan' }>, event: PointerEvent): void {
  view.x += event.clientX - state.lastX
  view.y += event.clientY - state.lastY
  state.lastX = event.clientX
  state.lastY = event.clientY
  userMovedView()
}

canvas.addEventListener('pointerdown', (event) => {
  const position = pointerPosition(event)
  const node = nodeAt(position.x, position.y)
  canvas.setPointerCapture(event.pointerId)
  hideTooltip()
  if (node < 0) {
    drag = { kind: 'pan', lastX: event.clientX, lastY: event.clientY }
    canvas.classList.add('panning')
    return
  }
  drag = { kind: 'node', node, startX: event.clientX, startY: event.clientY, moved: false }
  simulation.pinned[node] = 1
})

canvas.addEventListener('pointermove', (event) => {
  if (drag === null) {
    const position = pointerPosition(event)
    hover(position.x, position.y)
  } else if (drag.kind === 'pan') {
    panView(drag, event)
  } else {
    dragNode(drag, event)
  }
})

canvas.addEventListener('pointerup', () => {
  if (drag === null) return
  if (drag.kind === 'node') {
    simulation.pinned[drag.node] = 0
    if (!drag.moved && !nodes[drag.node].ghost) send('open', { key: nodes[drag.node].key })
  }
  canvas.classList.remove('panning')
  drag = null
})

canvas.addEventListener('pointerleave', () => {
  if (drag === null) {
    setHovered(-1)
    hideTooltip()
  }
})

canvas.addEventListener(
  'wheel',
  (event) => {
    event.preventDefault()
    const position = pointerPosition(event)
    zoomAt(position.x, position.y, event.deltaY < 0 ? ZOOM_STEP : 1 / ZOOM_STEP)
  },
  { passive: false },
)

// ---- controles y mensajes ----

modeSelect.addEventListener('change', () => send('mode', { value: modeSelect.value }))
depthSelect.addEventListener('change', () => send('depth', { value: Number(depthSelect.value) }))
folderSelect.addEventListener('change', () => send('folder', { value: folderSelect.value }))
pickFolderButton.addEventListener('click', () => send('pickFolder'))
currentButton.addEventListener('click', () => send('current'))
refreshButton.addEventListener('click', () => send('refresh'))
gearButton.addEventListener('click', () => {
  settingsPanel.toggle()
  gearButton.setAttribute('aria-pressed', String(settingsPanel.isOpen()))
})
fitButton.addEventListener('click', () => {
  autoFit = true
  fitView()
})
searchInput.addEventListener('input', () => {
  query = searchInput.value.trim().toLowerCase()
  updateMatches()
  requestDraw()
})

window.addEventListener('message', (event: MessageEvent) => {
  const message = event.data as PageInfo | SettingsMessage
  if (message?.op === 'settings') receiveSettings(message)
  else if (message?.op === 'graph') loadGraph(message)
})

new ResizeObserver(resizeCanvas).observe(stage)
// VS Code cambia de tema reescribiendo las variables --vscode-* del <html> y la clase del <body>.
const themeObserver = new MutationObserver(() => {
  theme = readTheme()
  forgetLabelWidths()
  colorCache.clear()
  recolor()
})
themeObserver.observe(document.documentElement, { attributes: true })
themeObserver.observe(document.body, { attributes: true })

resizeCanvas()
send('ready')
