import { describe, expect, it } from 'vitest'
import { placeLabels, type LabelRequest } from '../src/page/labels'

function request(node: number, x: number, y: number, width = 60, height = 11): LabelRequest {
  return { node, x, y, width, height }
}

describe('placeLabels', () => {
  it('keeps the higher priority label when two overlap', () => {
    const placed = placeLabels([request(0, 100, 100), request(1, 110, 105)], 10)
    expect(placed.map((label) => label.node)).toEqual([0])
  })

  it('places labels that only touch the padding of each other apart', () => {
    const placed = placeLabels([request(0, 100, 100), request(1, 100, 130)], 10)
    expect(placed.map((label) => label.node)).toEqual([0, 1])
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

  it('centres the label horizontally on the anchor', () => {
    const [label] = placeLabels([request(0, 100, 50, 40)], 1)
    expect(label.left).toBe(80)
    expect(label.top).toBe(50)
  })
})
