import { describe, expect, it } from 'vitest'
import {
  MIN_ALPHA,
  buildAdjacency,
  createSimulation,
  isSettled,
  runSlice,
  seedPositions,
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
