// Colocación de etiquetas sin solapes: avaricioso por prioridad, una etiqueta se descarta
// si su caja toca otra ya colocada.

const PADDING = 2

export interface LabelRequest {
  node: number
  // Punto central superior de la etiqueta, en píxeles de pantalla.
  x: number
  y: number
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

// `requests` ya viene ordenado de mayor a menor prioridad.
export function placeLabels(requests: LabelRequest[], maxLabels: number): PlacedLabel[] {
  const placed: PlacedLabel[] = []
  const boxes: Box[] = []
  for (const request of requests) {
    if (placed.length >= maxLabels) break
    const box = boxOf(request)
    if (boxes.some((other) => overlaps(box, other))) continue
    boxes.push(box)
    placed.push({ node: request.node, left: request.x - request.width / 2, top: request.y })
  }
  return placed
}

function boxOf(request: LabelRequest): Box {
  const left = request.x - request.width / 2 - PADDING
  const top = request.y - PADDING
  return { left, top, right: left + request.width + PADDING * 2, bottom: top + request.height + PADDING * 2 }
}

function overlaps(a: Box, b: Box): boolean {
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom
}
