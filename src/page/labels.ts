// Colocación de etiquetas sin solapes: avaricioso por prioridad, una etiqueta se descarta
// si su caja toca otra ya colocada.

const PADDING = 2
const GAP = 3
// Solo los nodos más prioritarios cuentan como obstáculo: acota el coste en grafos grandes.
const OBSTACLE_NODES = 300

export interface LabelRequest {
  node: number
  // Centro del nodo y radio, en píxeles de pantalla.
  x: number
  y: number
  radius: number
  width: number
  height: number
}

export interface PlacedLabel {
  node: number
  left: number
  top: number
}

interface Box {
  left: number
  top: number
  right: number
  bottom: number
}

// `requests` ya viene ordenado de mayor a menor prioridad. Cada etiqueta prueba debajo del nodo,
// encima, a la derecha y a la izquierda, y se descarta si ningún sitio está libre.
export function placeLabels(requests: LabelRequest[], maxLabels: number): PlacedLabel[] {
  const placed: PlacedLabel[] = []
  const boxes: Box[] = []
  const obstacles = requests.slice(0, OBSTACLE_NODES)
  for (const request of requests) {
    if (placed.length >= maxLabels) break
    const spots = candidateSpots(request)
    const free = spots.filter((spot) => !boxes.some((other) => overlaps(boxAt(spot.left, spot.top, request), other)))
    // Se prefiere un sitio que además no tape otros nodos; si no hay, vale el que solo evita etiquetas.
    const clearOfNodes = free.find((spot) => !coversNode(boxAt(spot.left, spot.top, request), obstacles, request.node))
    const spot = clearOfNodes ?? free[0]
    if (spot === undefined) continue
    boxes.push(boxAt(spot.left, spot.top, request))
    placed.push({ node: request.node, left: spot.left, top: spot.top })
  }
  return placed
}

function candidateSpots(request: LabelRequest): Array<{ left: number; top: number }> {
  const { x, y, radius, width, height } = request
  const centeredLeft = x - width / 2
  const centeredTop = y - height / 2
  return [
    { left: centeredLeft, top: y + radius + GAP },
    { left: centeredLeft, top: y - radius - GAP - height },
    { left: x + radius + GAP, top: centeredTop },
    { left: x - radius - GAP - width, top: centeredTop },
  ]
}

function boxAt(left: number, top: number, request: LabelRequest): Box {
  return {
    left: left - PADDING,
    top: top - PADDING,
    right: left + request.width + PADDING,
    bottom: top + request.height + PADDING,
  }
}

function coversNode(box: Box, obstacles: LabelRequest[], ownNode: number): boolean {
  return obstacles.some((other) => {
    if (other.node === ownNode) return false
    const nearestX = Math.max(box.left, Math.min(other.x, box.right))
    const nearestY = Math.max(box.top, Math.min(other.y, box.bottom))
    return Math.hypot(other.x - nearestX, other.y - nearestY) < other.radius
  })
}

function overlaps(a: Box, b: Box): boolean {
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom
}
