// Genera media/icon.png (128x128): un grafo pequeño sobre fondo redondeado.
// Uso: node scripts/make-icon.mjs
import { deflateSync } from 'node:zlib'
import { writeFileSync } from 'node:fs'

const SIZE = 128
const SCALE = 4
const BIG = SIZE * SCALE

const BACKGROUND = [43, 58, 103]
const EDGE = [150, 165, 215]
const NODE = [255, 255, 255]
const GHOST = [150, 165, 215]

const CORNER_RADIUS = 26 * SCALE
const EDGE_WIDTH = 3 * SCALE

const nodes = [
  { x: 36, y: 44, r: 10 },
  { x: 92, y: 36, r: 13 },
  { x: 64, y: 92, r: 11 },
]
const ghost = { x: 100, y: 96, r: 8 }
const edges = [[0, 1], [0, 2], [1, 2]]

const pixels = new Float32Array(BIG * BIG * 4)

function blend(x, y, color, coverage) {
  const offset = (y * BIG + x) * 4
  const alpha = coverage + pixels[offset + 3] * (1 - coverage)
  for (let channel = 0; channel < 3; channel++) {
    const mixed = color[channel] * coverage + pixels[offset + channel] * pixels[offset + 3] * (1 - coverage)
    pixels[offset + channel] = alpha === 0 ? 0 : mixed / alpha
  }
  pixels[offset + 3] = alpha
}

function fill(isInside, color) {
  for (let y = 0; y < BIG; y++) {
    for (let x = 0; x < BIG; x++) {
      if (isInside(x + 0.5, y + 0.5)) blend(x, y, color, 1)
    }
  }
}

function insideRoundedSquare(x, y) {
  const half = BIG / 2 - CORNER_RADIUS
  const dx = Math.max(Math.abs(x - BIG / 2) - half, 0)
  const dy = Math.max(Math.abs(y - BIG / 2) - half, 0)
  return dx * dx + dy * dy <= CORNER_RADIUS * CORNER_RADIUS
}

function distanceToSegment(x, y, a, b) {
  const abx = b.x - a.x
  const aby = b.y - a.y
  const t = Math.max(0, Math.min(1, ((x - a.x) * abx + (y - a.y) * aby) / (abx * abx + aby * aby)))
  return Math.hypot(x - (a.x + t * abx), y - (a.y + t * aby))
}

const big = (point) => ({ x: point.x * SCALE, y: point.y * SCALE, r: point.r * SCALE })

fill(insideRoundedSquare, BACKGROUND)

for (const [from, to] of edges) {
  const a = big(nodes[from])
  const b = big(nodes[to])
  fill((x, y) => distanceToSegment(x, y, a, b) <= EDGE_WIDTH / 2, EDGE)
}
const ghostBig = big(ghost)
fill((x, y) => distanceToSegment(x, y, big(nodes[1]), ghostBig) <= EDGE_WIDTH / 2, EDGE)

for (const node of nodes.map(big)) {
  fill((x, y) => Math.hypot(x - node.x, y - node.y) <= node.r, NODE)
}
const ring = 2.5 * SCALE
fill((x, y) => {
  const distance = Math.hypot(x - ghostBig.x, y - ghostBig.y)
  return distance <= ghostBig.r && distance >= ghostBig.r - ring
}, GHOST)

function downsample() {
  const rows = []
  for (let y = 0; y < SIZE; y++) {
    const row = Buffer.alloc(1 + SIZE * 4)
    for (let x = 0; x < SIZE; x++) {
      let alphaSum = 0
      const colorSum = [0, 0, 0]
      for (let sy = 0; sy < SCALE; sy++) {
        for (let sx = 0; sx < SCALE; sx++) {
          const offset = ((y * SCALE + sy) * BIG + x * SCALE + sx) * 4
          const alpha = pixels[offset + 3]
          alphaSum += alpha
          for (let channel = 0; channel < 3; channel++) colorSum[channel] += pixels[offset + channel] * alpha
        }
      }
      const samples = SCALE * SCALE
      for (let channel = 0; channel < 3; channel++) {
        row[1 + x * 4 + channel] = alphaSum === 0 ? 0 : Math.round(colorSum[channel] / alphaSum)
      }
      row[1 + x * 4 + 3] = Math.round((alphaSum / samples) * 255)
    }
    rows.push(row)
  }
  return Buffer.concat(rows)
}

function crc32(buffer) {
  let crc = 0xffffffff
  for (const byte of buffer) {
    crc ^= byte
    for (let bit = 0; bit < 8; bit++) crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1
  }
  return (crc ^ 0xffffffff) >>> 0
}

function chunk(type, data) {
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length)
  const body = Buffer.concat([Buffer.from(type), data])
  const checksum = Buffer.alloc(4)
  checksum.writeUInt32BE(crc32(body))
  return Buffer.concat([length, body, checksum])
}

const header = Buffer.alloc(13)
header.writeUInt32BE(SIZE, 0)
header.writeUInt32BE(SIZE, 4)
header[8] = 8 // 8 bits por canal
header[9] = 6 // RGBA

const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  chunk('IHDR', header),
  chunk('IDAT', deflateSync(downsample())),
  chunk('IEND', Buffer.alloc(0)),
])
writeFileSync('media/icon.png', png)
console.log('media/icon.png', png.length, 'bytes')
