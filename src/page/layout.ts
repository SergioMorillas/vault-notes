// Simulación de fuerzas del grafo: repulsión Barnes–Hut, muelles en las aristas, gravedad al centro
// y colisión entre círculos.

import { defaultSettings } from '../graphSettings'
import { GOLDEN_ANGLE, QuadTree } from './quadtree'
import { BASE_LINK_DISTANCE, layoutParams, type LayoutParams } from './scaling'

export const MIN_ALPHA = 0.03
const SPRING = 0.05
// Aristas entre nodos de más grado que esto se ablandan: con cientos de enlaces por nota los muelles sumados aplastarían el grafo.
const SPRING_FULL_DEGREE = 3
const COLLISION_STRENGTH = 0.5
// La colisión es la fuerza más cara y solo importa con el layout ya formado: entra al bajar de
// COLLISION_FROM_ALPHA y cada COLLISION_EVERY pasos. Al enfriarse del todo, RELAX_PASSES pasadas
// extra solo de colisión rematan los solapes que los muelles hayan vuelto a cerrar.
const COLLISION_FROM_ALPHA = 0.3
const COLLISION_EVERY = 2
const RELAX_PASSES = 5
const DAMPING = 0.6
const COOLING = 0.985
const THETA = 0.9
// La siembra no depende de los ajustes: el layout la ensancha después.
const SEED_SPACING = BASE_LINK_DISTANCE * 0.6
const SEED_JITTER = BASE_LINK_DISTANCE * 0.5
export const REHEAT_ALPHA = 0.3

export interface Adjacency {
  // Los vecinos de i son targets[offsets[i] .. offsets[i + 1]).
  offsets: Int32Array
  targets: Int32Array
}

export interface Simulation {
  count: number
  x: Float64Array
  y: Float64Array
  vx: Float64Array
  vy: Float64Array
  pinned: Uint8Array
  edgeFrom: Int32Array
  edgeTo: Int32Array
  edgeSpring: Float64Array
  alpha: number
  repulsion: number
  linkDistance: number
  gravity: number
  // Radio de colisión de cada nodo en coordenadas del mundo; 0 = sin colisión.
  radius: Float64Array
  maxRadius: number
  steps: number
  relaxPasses: number
  tree: QuadTree
}

export interface Position {
  x: number
  y: number
}

export function buildAdjacency(count: number, edges: Array<[number, number]>): Adjacency {
  const offsets = new Int32Array(count + 1)
  for (const [from, to] of edges) {
    offsets[from + 1]++
    offsets[to + 1]++
  }
  for (let node = 0; node < count; node++) offsets[node + 1] += offsets[node]
  const targets = new Int32Array(offsets[count])
  const filled = offsets.slice(0, count)
  for (const [from, to] of edges) {
    targets[filled[from]++] = to
    targets[filled[to]++] = from
  }
  return { offsets, targets }
}

function springStrengths(count: number, edges: Array<[number, number]>): Float64Array {
  const degree = new Int32Array(count)
  for (const [from, to] of edges) {
    degree[from]++
    degree[to]++
  }
  return Float64Array.from(edges, ([from, to]) => {
    const lowest = Math.min(degree[from], degree[to])
    return SPRING / Math.max(1, lowest / SPRING_FULL_DEGREE)
  })
}

export function createSimulation(
  positions: Position[],
  edges: Array<[number, number]>,
  params: LayoutParams = layoutParams(positions.length, defaultSettings()),
): Simulation {
  const count = positions.length
  const x = new Float64Array(count)
  const y = new Float64Array(count)
  positions.forEach((position, node) => {
    x[node] = position.x
    y[node] = position.y
  })
  return {
    count,
    x,
    y,
    vx: new Float64Array(count),
    vy: new Float64Array(count),
    pinned: new Uint8Array(count),
    edgeFrom: Int32Array.from(edges, (edge) => edge[0]),
    edgeTo: Int32Array.from(edges, (edge) => edge[1]),
    edgeSpring: springStrengths(count, edges),
    alpha: 1,
    repulsion: params.repulsion,
    linkDistance: params.linkDistance,
    gravity: params.gravity,
    radius: new Float64Array(count),
    maxRadius: 0,
    steps: 0,
    relaxPasses: 0,
    tree: new QuadTree(x, y),
  }
}

export function setLayoutParams(sim: Simulation, params: LayoutParams): void {
  sim.repulsion = params.repulsion
  sim.linkDistance = params.linkDistance
  sim.gravity = params.gravity
}

export function setCollisionRadii(sim: Simulation, radii: ArrayLike<number>): void {
  sim.radius.set(radii)
  sim.maxRadius = sim.radius.reduce((largest, radius) => Math.max(largest, radius), 0)
}

// Los nodos conocidos conservan su posición; el resto se siembra en espiral de girasol
// en orden de recorrido en anchura, para que los conectados queden cerca desde el primer frame.
export function seedPositions(
  count: number,
  adjacency: Adjacency,
  previous: Array<Position | undefined>,
): Position[] {
  const positions: Array<Position | undefined> = previous.slice(0, count)
  const queue: number[] = []
  const queued = new Uint8Array(count)
  const enqueue = (node: number) => {
    queued[node] = 1
    queue.push(node)
  }
  let spiralRank = 0
  let head = 0
  for (const start of byDegreeDescending(count, adjacency)) {
    if (queued[start]) continue
    enqueue(start)
    while (head < queue.length) {
      const node = queue[head++]
      if (positions[node] === undefined) {
        positions[node] = seedNearKnown(node, adjacency, previous) ?? spiralPosition(spiralRank++)
      }
      for (let slot = adjacency.offsets[node]; slot < adjacency.offsets[node + 1]; slot++) {
        if (!queued[adjacency.targets[slot]]) enqueue(adjacency.targets[slot])
      }
    }
  }
  return positions as Position[]
}

function byDegreeDescending(count: number, adjacency: Adjacency): number[] {
  const nodes = Array.from({ length: count }, (_, node) => node)
  const degree = (node: number) => adjacency.offsets[node + 1] - adjacency.offsets[node]
  return nodes.sort((a, b) => degree(b) - degree(a))
}

function spiralPosition(rank: number): Position {
  const radius = SEED_SPACING * Math.sqrt(rank + 0.5)
  const angle = rank * GOLDEN_ANGLE
  return { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius }
}

// Junto a un vecino de la carga anterior, si lo hay: un nodo nuevo aparece al lado de lo que ya estaba.
function seedNearKnown(node: number, adjacency: Adjacency, previous: Array<Position | undefined>): Position | undefined {
  for (let slot = adjacency.offsets[node]; slot < adjacency.offsets[node + 1]; slot++) {
    const neighbor = previous[adjacency.targets[slot]]
    if (neighbor === undefined) continue
    const angle = node * GOLDEN_ANGLE
    return { x: neighbor.x + Math.cos(angle) * SEED_JITTER, y: neighbor.y + Math.sin(angle) * SEED_JITTER }
  }
  return undefined
}

function applyRepulsion(sim: Simulation): void {
  const strength = sim.repulsion * sim.alpha
  sim.tree.build(sim.count)
  for (let node = 0; node < sim.count; node++) {
    sim.tree.repulsionOn(node, strength, THETA)
    sim.vx[node] += sim.tree.forceX
    sim.vy[node] += sim.tree.forceY
  }
}

function applySprings(sim: Simulation): void {
  for (let edge = 0; edge < sim.edgeFrom.length; edge++) {
    const from = sim.edgeFrom[edge]
    const to = sim.edgeTo[edge]
    const dx = sim.x[to] - sim.x[from]
    const dy = sim.y[to] - sim.y[from]
    const distance = Math.sqrt(dx * dx + dy * dy) || 1
    const pull = (distance - sim.linkDistance) * sim.edgeSpring[edge] * sim.alpha
    sim.vx[from] += (dx / distance) * pull
    sim.vy[from] += (dy / distance) * pull
    sim.vx[to] -= (dx / distance) * pull
    sim.vy[to] -= (dy / distance) * pull
  }
}

function applyGravity(sim: Simulation): void {
  for (let node = 0; node < sim.count; node++) {
    sim.vx[node] -= sim.x[node] * sim.gravity * sim.alpha
    sim.vy[node] -= sim.y[node] * sim.gravity * sim.alpha
  }
}

function pushApart(sim: Simulation, node: number, other: number): void {
  const minDistance = sim.radius[node] + sim.radius[other]
  let dx = sim.x[node] - sim.x[other]
  let dy = sim.y[node] - sim.y[other]
  let distance = Math.hypot(dx, dy)
  if (distance >= minDistance) return
  if (distance < 1e-6) {
    dx = Math.cos(node * GOLDEN_ANGLE)
    dy = Math.sin(node * GOLDEN_ANGLE)
    distance = 1
  }
  // Mueve posiciones y no velocidades: el amortiguado se comería la corrección y los solapes quedarían.
  const push = ((minDistance - distance) / distance) * COLLISION_STRENGTH
  if (!sim.pinned[node]) {
    sim.x[node] += dx * push
    sim.y[node] += dy * push
  }
  if (!sim.pinned[other]) {
    sim.x[other] -= dx * push
    sim.y[other] -= dy * push
  }
}

// Cada par lo resuelve su nodo de mayor radio (a igualdad, el de mayor índice): dos radios
// solapan a menos de 2·radio del mayor, así la ventana de búsqueda no depende del radio máximo del grafo.
function resolveCollisions(sim: Simulation): void {
  let current = 0
  const visit = (other: number) => {
    const larger = sim.radius[current] - sim.radius[other] || current - other
    if (larger > 0) pushApart(sim, current, other)
  }
  for (current = 0; current < sim.count; current++) {
    sim.tree.forEachNear(current, 2 * sim.radius[current], visit)
  }
}

function moveNodes(sim: Simulation): void {
  // Tope de desplazamiento por paso: un nodo con cientos de enlaces haría diverger el integrador explícito.
  const maxStep = sim.linkDistance
  for (let node = 0; node < sim.count; node++) {
    sim.vx[node] *= DAMPING
    sim.vy[node] *= DAMPING
    const speed = Math.hypot(sim.vx[node], sim.vy[node])
    if (speed > maxStep) {
      sim.vx[node] *= maxStep / speed
      sim.vy[node] *= maxStep / speed
    }
    if (sim.pinned[node]) continue
    sim.x[node] += sim.vx[node]
    sim.y[node] += sim.vy[node]
  }
}

function shouldCollide(sim: Simulation): boolean {
  return sim.maxRadius > 0 && sim.alpha <= COLLISION_FROM_ALPHA && sim.steps % COLLISION_EVERY === 0
}

function relaxOverlaps(sim: Simulation): void {
  sim.tree.build(sim.count)
  resolveCollisions(sim)
  sim.relaxPasses++
}

export function step(sim: Simulation): void {
  if (isCooled(sim) && sim.maxRadius > 0 && sim.relaxPasses < RELAX_PASSES) {
    relaxOverlaps(sim)
    return
  }
  applyRepulsion(sim)
  if (shouldCollide(sim)) resolveCollisions(sim)
  applySprings(sim)
  applyGravity(sim)
  moveNodes(sim)
  sim.alpha *= COOLING
  sim.steps++
}

function isCooled(sim: Simulation): boolean {
  return sim.alpha <= MIN_ALPHA
}

export function isSettled(sim: Simulation): boolean {
  return isCooled(sim) && (sim.maxRadius === 0 || sim.relaxPasses >= RELAX_PASSES)
}

export function reheat(sim: Simulation, alpha: number): void {
  sim.alpha = Math.max(sim.alpha, alpha)
  sim.relaxPasses = 0
}

// Pasos hasta agotar el presupuesto de tiempo, con al menos uno y a lo sumo `maxSteps`.
export function runSlice(sim: Simulation, budgetMs: number, maxSteps: number): number {
  const deadline = performance.now() + budgetMs
  let steps = 0
  do {
    step(sim)
    steps++
  } while (steps < maxSteps && !isSettled(sim) && performance.now() < deadline)
  return steps
}
