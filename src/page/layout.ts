// Simulación de fuerzas del grafo: repulsión Barnes–Hut, muelles en las aristas y gravedad al centro.

import { GOLDEN_ANGLE, QuadTree } from './quadtree'

export const REPULSION = 900
export const LINK_DISTANCE = 60
export const MIN_ALPHA = 0.03
// Hasta este número de nodos la repulsión es la base; por encima crece con el grafo para que no se apelmace.
const FULL_REPULSION_NODES = 100
const SPRING = 0.05
// Aristas entre nodos de más grado que esto se ablandan: con cientos de enlaces por nota los muelles sumados aplastarían el grafo.
const SPRING_FULL_DEGREE = 3
const GRAVITY = 0.012
const DAMPING = 0.6
const COOLING = 0.985
const THETA = 0.9
// Tope de desplazamiento por paso: un nodo con cientos de enlaces haría diverger el integrador explícito.
const MAX_STEP_DISTANCE = LINK_DISTANCE
const SEED_SPACING = LINK_DISTANCE * 0.6
const SEED_JITTER = LINK_DISTANCE * 0.5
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

export function createSimulation(positions: Position[], edges: Array<[number, number]>): Simulation {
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
    repulsion: REPULSION * Math.max(1, count / FULL_REPULSION_NODES),
    tree: new QuadTree(x, y),
  }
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
    const pull = (distance - LINK_DISTANCE) * sim.edgeSpring[edge] * sim.alpha
    sim.vx[from] += (dx / distance) * pull
    sim.vy[from] += (dy / distance) * pull
    sim.vx[to] -= (dx / distance) * pull
    sim.vy[to] -= (dy / distance) * pull
  }
}

function applyGravity(sim: Simulation): void {
  for (let node = 0; node < sim.count; node++) {
    sim.vx[node] -= sim.x[node] * GRAVITY * sim.alpha
    sim.vy[node] -= sim.y[node] * GRAVITY * sim.alpha
  }
}

function moveNodes(sim: Simulation): void {
  for (let node = 0; node < sim.count; node++) {
    sim.vx[node] *= DAMPING
    sim.vy[node] *= DAMPING
    const speed = Math.hypot(sim.vx[node], sim.vy[node])
    if (speed > MAX_STEP_DISTANCE) {
      sim.vx[node] *= MAX_STEP_DISTANCE / speed
      sim.vy[node] *= MAX_STEP_DISTANCE / speed
    }
    if (sim.pinned[node]) continue
    sim.x[node] += sim.vx[node]
    sim.y[node] += sim.vy[node]
  }
}

export function step(sim: Simulation): void {
  applyRepulsion(sim)
  applySprings(sim)
  applyGravity(sim)
  moveNodes(sim)
  sim.alpha *= COOLING
}

export function isSettled(sim: Simulation): boolean {
  return sim.alpha <= MIN_ALPHA
}

export function reheat(sim: Simulation, alpha: number): void {
  sim.alpha = Math.max(sim.alpha, alpha)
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
