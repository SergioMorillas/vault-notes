// Rejilla uniforme para saber qué nodo hay bajo el puntero sin recorrerlos todos.

const NOT_FOUND = -1
const CELL_KEY_STRIDE = 1 << 16

export class HitGrid {
  private cells = new Map<number, number[]>()
  private cellSize = 1

  // `cellSize` debe ser al menos el mayor radio de acierto: se miran las 9 celdas de alrededor.
  rebuild(x: Float64Array, y: Float64Array, count: number, cellSize: number): void {
    this.cells = new Map()
    this.cellSize = cellSize
    for (let node = 0; node < count; node++) {
      const key = this.keyAt(x[node], y[node])
      const cell = this.cells.get(key)
      if (cell === undefined) this.cells.set(key, [node])
      else cell.push(node)
    }
  }

  // El nodo más cercano al punto cuyo radio de acierto lo contiene, o -1. Los nodos pintados al
  // final (índice mayor) ganan los empates exactos, que es lo que se ve encima.
  find(px: number, py: number, x: Float64Array, y: Float64Array, hitRadius: (node: number) => number): number {
    const cellX = Math.floor(px / this.cellSize)
    const cellY = Math.floor(py / this.cellSize)
    let best = NOT_FOUND
    let bestDistance = Infinity
    for (let offsetY = -1; offsetY <= 1; offsetY++) {
      for (let offsetX = -1; offsetX <= 1; offsetX++) {
        const cell = this.cells.get(keyOf(cellX + offsetX, cellY + offsetY))
        if (cell === undefined) continue
        for (const node of cell) {
          const distance = Math.hypot(x[node] - px, y[node] - py)
          if (distance <= hitRadius(node) && distance <= bestDistance) {
            best = node
            bestDistance = distance
          }
        }
      }
    }
    return best
  }

  private keyAt(px: number, py: number): number {
    return keyOf(Math.floor(px / this.cellSize), Math.floor(py / this.cellSize))
  }
}

function keyOf(cellX: number, cellY: number): number {
  return cellX * CELL_KEY_STRIDE + cellY
}
