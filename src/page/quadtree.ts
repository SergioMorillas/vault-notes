// Quadtree de Barnes–Hut: la repulsión entre todos los pares en O(n log n).
// Los nodos viven en arrays planos para no crear objetos en cada paso.

const NO_BODY = -1
const NO_CHILD = -1
const MAX_DEPTH = 40
const INITIAL_CAPACITY = 256
export const GOLDEN_ANGLE = 2.399963

export class QuadTree {
  private capacity = 0
  private used = 0
  private centerX = new Float64Array(0)
  private centerY = new Float64Array(0)
  private half = new Float64Array(0)
  private mass = new Int32Array(0)
  private sumX = new Float64Array(0)
  private sumY = new Float64Array(0)
  // Cuerpo de una hoja con uno solo; NO_BODY en las celdas internas.
  private body = new Int32Array(0)
  private children = new Int32Array(0)
  private readonly stack = new Int32Array(MAX_DEPTH * 4 + 8)

  forceX = 0
  forceY = 0

  constructor(
    private readonly x: Float64Array,
    private readonly y: Float64Array,
  ) {
    this.grow(INITIAL_CAPACITY)
  }

  build(count: number): void {
    this.used = 0
    if (count === 0) return
    const box = this.boundingBox(count)
    this.newNode(box.centerX, box.centerY, box.half)
    for (let body = 0; body < count; body++) this.insert(body)
  }

  // Fuerza de repulsión 1/d² sobre `body` en (forceX, forceY). Con theta = 0 coincide con la suma exacta.
  repulsionOn(body: number, strength: number, theta: number): void {
    const thetaSquared = theta * theta
    const px = this.x[body]
    const py = this.y[body]
    let forceX = 0
    let forceY = 0
    let top = 0
    this.stack[top++] = 0
    while (top > 0) {
      const node = this.stack[--top]
      const mass = this.mass[node]
      const isLeaf = this.body[node] !== NO_BODY
      if (isLeaf && this.body[node] === body) continue
      let dx = px - this.sumX[node] / mass
      let dy = py - this.sumY[node] / mass
      let distanceSquared = dx * dx + dy * dy
      const side = this.half[node] * 2
      if (isLeaf || side * side < thetaSquared * distanceSquared) {
        if (distanceSquared < 1) {
          dx = Math.cos(body * GOLDEN_ANGLE)
          dy = Math.sin(body * GOLDEN_ANGLE)
          distanceSquared = 1
        }
        const push = (strength * mass) / (distanceSquared * Math.sqrt(distanceSquared))
        forceX += dx * push
        forceY += dy * push
        continue
      }
      for (let quadrant = 0; quadrant < 4; quadrant++) {
        const child = this.children[node * 4 + quadrant]
        if (child !== NO_CHILD) this.stack[top++] = child
      }
    }
    this.forceX = forceX
    this.forceY = forceY
  }

  // Candidatos a estar dentro de la ventana cuadrada de lado 2·reach centrada en `body`: todos los
  // que caen dentro y algunos de las celdas que la rozan. Quien llama comprueba la distancia real.
  forEachNear(body: number, reach: number, visit: (other: number) => void): void {
    const px = this.x[body]
    const py = this.y[body]
    let top = 0
    this.stack[top++] = 0
    while (top > 0) {
      const node = this.stack[--top]
      const farthest = this.half[node] + reach
      if (Math.abs(this.centerX[node] - px) > farthest || Math.abs(this.centerY[node] - py) > farthest) continue
      const resident = this.body[node]
      if (resident !== NO_BODY) {
        if (resident !== body) visit(resident)
        continue
      }
      for (let quadrant = 0; quadrant < 4; quadrant++) {
        const child = this.children[node * 4 + quadrant]
        if (child !== NO_CHILD) this.stack[top++] = child
      }
    }
  }

  private boundingBox(count: number): { centerX: number; centerY: number; half: number } {
    let minX = Infinity
    let maxX = -Infinity
    let minY = Infinity
    let maxY = -Infinity
    for (let body = 0; body < count; body++) {
      minX = Math.min(minX, this.x[body])
      maxX = Math.max(maxX, this.x[body])
      minY = Math.min(minY, this.y[body])
      maxY = Math.max(maxY, this.y[body])
    }
    return {
      centerX: (minX + maxX) / 2,
      centerY: (minY + maxY) / 2,
      half: Math.max(maxX - minX, maxY - minY, 1) / 2 + 1,
    }
  }

  private insert(body: number): void {
    let node = 0
    for (let depth = 0; ; depth++) {
      const wasEmpty = this.mass[node] === 0
      this.addMass(node, body)
      if (wasEmpty) {
        this.body[node] = body
        return
      }
      const resident = this.body[node]
      // A profundidad máxima (cuerpos casi coincidentes) la hoja los agrega en vez de dividirse.
      if (resident !== NO_BODY && depth >= MAX_DEPTH) return
      if (resident !== NO_BODY) this.moveResidentDown(node, resident)
      node = this.childFor(node, body)
    }
  }

  private moveResidentDown(node: number, resident: number): void {
    this.body[node] = NO_BODY
    const child = this.childFor(node, resident)
    this.addMass(child, resident)
    this.body[child] = resident
  }

  private addMass(node: number, body: number): void {
    this.mass[node] += 1
    this.sumX[node] += this.x[body]
    this.sumY[node] += this.y[body]
  }

  private childFor(node: number, body: number): number {
    const east = this.x[body] >= this.centerX[node] ? 1 : 0
    const south = this.y[body] >= this.centerY[node] ? 1 : 0
    const slot = node * 4 + east + south * 2
    if (this.children[slot] === NO_CHILD) {
      const quarter = this.half[node] / 2
      const child = this.newNode(
        this.centerX[node] + (east ? quarter : -quarter),
        this.centerY[node] + (south ? quarter : -quarter),
        quarter,
      )
      this.children[slot] = child
    }
    return this.children[slot]
  }

  private newNode(centerX: number, centerY: number, half: number): number {
    if (this.used === this.capacity) this.grow(this.capacity * 2)
    const node = this.used++
    this.centerX[node] = centerX
    this.centerY[node] = centerY
    this.half[node] = half
    this.mass[node] = 0
    this.sumX[node] = 0
    this.sumY[node] = 0
    this.body[node] = NO_BODY
    this.children.fill(NO_CHILD, node * 4, node * 4 + 4)
    return node
  }

  private grow(capacity: number): void {
    this.centerX = resized(this.centerX, capacity)
    this.centerY = resized(this.centerY, capacity)
    this.half = resized(this.half, capacity)
    this.mass = resized(this.mass, capacity)
    this.sumX = resized(this.sumX, capacity)
    this.sumY = resized(this.sumY, capacity)
    this.body = resized(this.body, capacity)
    this.children = resized(this.children, capacity * 4)
    this.capacity = capacity
  }
}

function resized<T extends Float64Array | Int32Array>(old: T, length: number): T {
  const bigger = new (old.constructor as new (length: number) => T)(length)
  bigger.set(old)
  return bigger
}
