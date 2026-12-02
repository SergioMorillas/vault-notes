import { describe, expect, it } from 'vitest'
import { HitGrid } from '../src/page/hitGrid'

const CELL_SIZE = 32
const RADIUS = () => 5

describe('HitGrid', () => {
  const x = Float64Array.from([0, 10, -100, 33])
  const y = Float64Array.from([0, 0, -100, 0])
  const grid = new HitGrid()
  grid.rebuild(x, y, 4, CELL_SIZE)

  it('finds the node under the point', () => {
    expect(grid.find(-100, -98, x, y, RADIUS)).toBe(2)
  })

  it('returns the closest node when two are in reach', () => {
    expect(grid.find(7, 0, x, y, () => 20)).toBe(1)
  })

  it('finds nodes in a neighbouring cell', () => {
    expect(grid.find(31, 0, x, y, RADIUS)).toBe(3)
  })

  it('returns -1 on empty space', () => {
    expect(grid.find(500, 500, x, y, RADIUS)).toBe(-1)
  })
})
