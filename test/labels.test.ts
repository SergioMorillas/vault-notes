import { describe, expect, it } from 'vitest'
import { placeLabels, type LabelRequest } from '../src/page/labels'

const RADIUS = 5

function request(node: number, x: number, y: number, width = 60, height = 11): LabelRequest {
  return { node, x, y, radius: RADIUS, width, height }
}

describe('placeLabels', () => {
  it('moves a label to another side instead of dropping it', () => {
    const placed = placeLabels([request(0, 100, 100), request(1, 110, 105)], 10)
    expect(placed.map((label) => label.node)).toEqual([0, 1])
    expect(placed[1].top).not.toBe(placed[0].top)
  })

  it('prefers a side that does not cover another node', () => {
    const [first] = placeLabels([request(0, 100, 100, 40), request(1, 100, 100 + RADIUS + 3 + 5)], 1)
    expect(first.top).toBeLessThan(100)
  })

  it('drops a label when no side is free', () => {
    const crowd = [request(0, 100, 100), request(1, 100, 100), request(2, 100, 100), request(3, 100, 100), request(4, 100, 100)]
    expect(placeLabels(crowd, 10).map((label) => label.node)).not.toContain(4)
  })

  it('puts the first label below the node, centred', () => {
    const [label] = placeLabels([request(0, 100, 50, 40)], 1)
    expect(label.left).toBe(80)
    expect(label.top).toBe(50 + RADIUS + 3)
  })

  it('never returns overlapping boxes on a dense cloud', () => {
    const requests: LabelRequest[] = []
    for (let node = 0; node < 400; node++) {
      requests.push(request(node, (node * 37) % 300, (node * 91) % 200))
    }
    const placed = placeLabels(requests, 400)
    for (let first = 0; first < placed.length; first++) {
      for (let second = first + 1; second < placed.length; second++) {
        const a = placed[first]
        const b = placed[second]
        const apart = a.left + 60 <= b.left || b.left + 60 <= a.left || a.top + 11 <= b.top || b.top + 11 <= a.top
        expect(apart).toBe(true)
      }
    }
  })

  it('stops at the label limit', () => {
    const requests = [request(0, 0, 0), request(1, 200, 0), request(2, 400, 0)]
    expect(placeLabels(requests, 2)).toHaveLength(2)
  })
})
