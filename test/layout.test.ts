import { describe, expect, it } from 'vitest'
import {
  MIN_ALPHA,
  buildAdjacency,
  createSimulation,
  isSettled,
  runSlice,
  seedPositions,
  setCollisionRadii,
  setLayoutParams,
  type Position,
} from '../src/page/layout'

type Edges = Array<[number, number]>

function settle(count: number, edges: Edges) {
  const adjacency = buildAdjacency(count, edges)
  const simulation = createSimulation(seedPositions(count, adjacency, new Array(count).fill(undefined)), edges)
  while (!isSettled(simulation)) runSlice(simulation, 1000, 50)
  return simulation
}

function distance(simulation: ReturnType<typeof settle>, a: number, b: number): number {
  return Math.hypot(simulation.x[a] - simulation.x[b], simulation.y[a] - simulation.y[b])
}

describe('buildAdjacency', () => {
  it('lists neighbours in both directions', () => {
    const adjacency = buildAdjacency(3, [
      [0, 1],
      [1, 2],
    ])
    const neighborsOf = (node: number) => [...adjacency.targets.slice(adjacency.offsets[node], adjacency.offsets[node + 1])]
    expect(neighborsOf(0)).toEqual([1])
    expect(neighborsOf(1).sort()).toEqual([0, 2])
    expect(neighborsOf(2)).toEqual([1])
  })
})

describe('seedPositions', () => {
  const edges: Edges = [
    [0, 1],
    [1, 2],
  ]

  it('places every node at a distinct finite position', () => {
    const positions = seedPositions(4, buildAdjacency(4, edges), [])
    const keys = new Set(positions.map((position) => `${position.x},${position.y}`))
    expect(keys.size).toBe(4)
    expect(positions.every((position) => Number.isFinite(position.x) && Number.isFinite(position.y))).toBe(true)
  })

  it('keeps the position of known nodes and puts a new neighbour next to them', () => {
    const known: Array<Position | undefined> = [{ x: 500, y: -300 }, { x: 510, y: -310 }, undefined]
    const positions = seedPositions(3, buildAdjacency(3, edges), known)
    expect(positions[0]).toEqual({ x: 500, y: -300 })
    expect(Math.hypot(positions[2].x - 510, positions[2].y + 310)).toBeLessThan(100)
  })
})

describe('simulation', () => {
  it('settles and stays finite on a small graph', () => {
    const simulation = settle(5, [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 4],
    ])
    expect(simulation.alpha).toBeLessThanOrEqual(MIN_ALPHA)
    expect(Array.from(simulation.x).every(Number.isFinite)).toBe(true)
  })

  it('lays a chain out in order: neighbours closer than the ends', () => {
    const simulation = settle(3, [
      [0, 1],
      [1, 2],
    ])
    expect(distance(simulation, 0, 1)).toBeLessThan(distance(simulation, 0, 2))
  })

  it('does not diverge on a hub with hundreds of links', () => {
    const count = 400
    const edges: Edges = Array.from({ length: count - 1 }, (_, leaf) => [0, leaf + 1])
    const simulation = settle(count, edges)
    const farthest = Math.max(...Array.from(simulation.x, (value, node) => Math.hypot(value, simulation.y[node])))
    expect(farthest).toBeLessThan(5000)
  })

  it('does not move pinned nodes', () => {
    const edges: Edges = [[0, 1]]
    const adjacency = buildAdjacency(2, edges)
    const simulation = createSimulation(seedPositions(2, adjacency, []), edges)
    const before = { x: simulation.x[0], y: simulation.y[0] }
    simulation.pinned[0] = 1
    runSlice(simulation, 1000, 20)
    expect({ x: simulation.x[0], y: simulation.y[0] }).toEqual(before)
  })
})

describe('collision', () => {
  const NODE_RADIUS = 8

  function settleCluster(count: number, collide: boolean) {
    const edges: Edges = Array.from({ length: count - 1 }, (_, leaf) => [0, leaf + 1])
    const adjacency = buildAdjacency(count, edges)
    const crowded = { repulsion: 50, linkDistance: 60, gravity: 0.012 }
    const simulation = createSimulation(seedPositions(count, adjacency, new Array(count).fill(undefined)), edges, crowded)
    if (collide) setCollisionRadii(simulation, new Array(count).fill(NODE_RADIUS))
    while (!isSettled(simulation)) runSlice(simulation, 1000, 50)
    return simulation
  }

  function worstOverlap(simulation: ReturnType<typeof settleCluster>): number {
    let worst = 0
    for (let a = 0; a < simulation.count; a++) {
      for (let b = a + 1; b < simulation.count; b++) {
        const gap = 2 * NODE_RADIUS - Math.hypot(simulation.x[a] - simulation.x[b], simulation.y[a] - simulation.y[b])
        worst = Math.max(worst, gap)
      }
    }
    return worst
  }

  it('keeps circles from overlapping in a dense star', () => {
    const simulation = settleCluster(40, true)
    expect(worstOverlap(simulation)).toBeLessThan(NODE_RADIUS * 0.25)
  })

  it('does nothing without radii', () => {
    const without = settleCluster(40, false)
    const withCollision = settleCluster(40, true)
    expect(worstOverlap(without)).toBeGreaterThan(worstOverlap(withCollision))
  })

  it('stays finite when two nodes start on the same spot', () => {
    const simulation = createSimulation([{ x: 5, y: 5 }, { x: 5, y: 5 }], [])
    setCollisionRadii(simulation, [NODE_RADIUS, NODE_RADIUS])
    runSlice(simulation, 1000, 20)
    expect(Number.isFinite(simulation.x[0]) && Number.isFinite(simulation.x[1])).toBe(true)
    expect(Math.hypot(simulation.x[0] - simulation.x[1], simulation.y[0] - simulation.y[1])).toBeGreaterThan(0)
  })
})

describe('setLayoutParams', () => {
  it('a longer link distance leaves connected nodes further apart', () => {
    const apart = (linkDistance: number) => {
      const simulation = createSimulation([{ x: 0, y: 0 }, { x: 10, y: 0 }], [[0, 1]])
      setLayoutParams(simulation, { repulsion: 0, linkDistance, gravity: 0 })
      while (!isSettled(simulation)) runSlice(simulation, 1000, 50)
      return Math.hypot(simulation.x[0] - simulation.x[1], simulation.y[0] - simulation.y[1])
    }
    expect(apart(120)).toBeGreaterThan(apart(30) * 2)
  })
})
