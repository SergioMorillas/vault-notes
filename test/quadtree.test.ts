import { describe, expect, it } from 'vitest'
import { QuadTree } from '../src/page/quadtree'

const STRENGTH = 900

function randomBodies(count: number, spread: number): { x: Float64Array; y: Float64Array } {
  let seed = 12345
  const next = () => {
    seed = (seed * 1103515245 + 12345) % 2147483648
    return seed / 2147483648
  }
  const x = new Float64Array(count)
  const y = new Float64Array(count)
  for (let body = 0; body < count; body++) {
    x[body] = (next() - 0.5) * spread
    y[body] = (next() - 0.5) * spread
  }
  return { x, y }
}

function bruteForce(x: Float64Array, y: Float64Array, body: number): { forceX: number; forceY: number } {
  let forceX = 0
  let forceY = 0
  for (let other = 0; other < x.length; other++) {
    if (other === body) continue
    const dx = x[body] - x[other]
    const dy = y[body] - y[other]
    const distanceSquared = dx * dx + dy * dy
    const distance = Math.sqrt(distanceSquared)
    const push = STRENGTH / distanceSquared
    forceX += (dx / distance) * push
    forceY += (dy / distance) * push
  }
  return { forceX, forceY }
}

describe('QuadTree', () => {
  it('with theta 0 matches the exact sum', () => {
    const { x, y } = randomBodies(200, 1000)
    const tree = new QuadTree(x, y)
    tree.build(x.length)
    for (let body = 0; body < x.length; body++) {
      tree.repulsionOn(body, STRENGTH, 0)
      const exact = bruteForce(x, y, body)
      expect(tree.forceX).toBeCloseTo(exact.forceX, 6)
      expect(tree.forceY).toBeCloseTo(exact.forceY, 6)
    }
  })

  it('with theta 0.9 stays close to the exact sum on a small graph', () => {
    const { x, y } = randomBodies(300, 1500)
    const tree = new QuadTree(x, y)
    tree.build(x.length)
    let totalError = 0
    let totalMagnitude = 0
    for (let body = 0; body < x.length; body++) {
      tree.repulsionOn(body, STRENGTH, 0.9)
      const exact = bruteForce(x, y, body)
      totalError += Math.hypot(tree.forceX - exact.forceX, tree.forceY - exact.forceY)
      totalMagnitude += Math.hypot(exact.forceX, exact.forceY)
    }
    expect(totalError / totalMagnitude).toBeLessThan(0.05)
  })

  it('survives coincident bodies', () => {
    const x = new Float64Array([5, 5, 5, 100])
    const y = new Float64Array([5, 5, 5, 100])
    const tree = new QuadTree(x, y)
    tree.build(x.length)
    for (let body = 0; body < x.length; body++) {
      tree.repulsionOn(body, STRENGTH, 0.9)
      expect(Number.isFinite(tree.forceX)).toBe(true)
      expect(Number.isFinite(tree.forceY)).toBe(true)
    }
  })
})
