import { describe, expect, it } from 'vitest'
import { defaultSettings } from '../src/graphSettings'
import {
  BASE_LINK_DISTANCE,
  BASE_REPULSION,
  BIG_GRAPH_EDGE_FADE,
  BIG_GRAPH_NODES,
  edgeOpacity,
  layoutParams,
  linkDistanceScale,
  repulsionScale,
} from '../src/page/scaling'

describe('scale with node count', () => {
  it('is 1 for small graphs', () => {
    expect(repulsionScale(50)).toBe(1)
    expect(linkDistanceScale(100)).toBe(1)
  })

  it('grows monotonically with the graph', () => {
    expect(linkDistanceScale(1200)).toBeGreaterThan(linkDistanceScale(300))
    expect(linkDistanceScale(5000)).toBeGreaterThan(linkDistanceScale(1200))
    expect(repulsionScale(1200)).toBe(12)
  })
})

describe('layoutParams', () => {
  it('multiplies the base by the user setting', () => {
    const settings = { ...defaultSettings(), repulsion: 2, linkDistance: 0.5, gravity: 0 }
    const params = layoutParams(50, settings)
    expect(params.repulsion).toBe(BASE_REPULSION * 2)
    expect(params.linkDistance).toBe(BASE_LINK_DISTANCE * 0.5)
    expect(params.gravity).toBe(0)
  })

  it('opens up big graphs on its own', () => {
    const small = layoutParams(50, defaultSettings())
    const big = layoutParams(1200, defaultSettings())
    expect(big.linkDistance).toBeGreaterThan(small.linkDistance)
    expect(big.repulsion).toBeGreaterThan(small.repulsion)
  })
})

describe('edgeOpacity', () => {
  it('fades edges only in big graphs', () => {
    const settings = defaultSettings()
    expect(edgeOpacity(BIG_GRAPH_NODES, settings)).toBe(1)
    expect(edgeOpacity(BIG_GRAPH_NODES + 1, settings)).toBe(BIG_GRAPH_EDGE_FADE)
  })

  it('respects the user opacity', () => {
    expect(edgeOpacity(10, { ...defaultSettings(), linkOpacity: 0.4 })).toBe(0.4)
  })
})
