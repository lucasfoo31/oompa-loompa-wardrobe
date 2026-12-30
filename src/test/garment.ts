import type { Pixels } from '../processing/alpha'

export type Point = [number, number]
export const SIZE = 500
export const turn = (points: Point[], degrees: number): Point[] => {
  const a = (degrees * Math.PI) / 180, c = SIZE / 2
  return points.map(([x, y]) => [c + (x - c) * Math.cos(a) - (y - c) * Math.sin(a), c + (x - c) * Math.sin(a) + (y - c) * Math.cos(a)])
}
/** Fills an outline, and can draw a dark line on it. */
export function garment(outline: Point[], line?: [Point, Point], contrast = 60): Pixels {
  const data = new Uint8ClampedArray(SIZE * SIZE * 4)
  for (let y = 0; y < SIZE; y++) {
    const cuts = outline.flatMap(([x1, y1], i) => {
      const [x2, y2] = outline[(i + 1) % outline.length]
      return y1 <= y !== y2 <= y ? [x1 + ((y - y1) * (x2 - x1)) / (y2 - y1)] : []
    }).sort((a, b) => a - b)
    for (let i = 0; i < cuts.length; i += 2)
      for (let x = Math.ceil(cuts[i]); x < cuts[i + 1]; x++) data.set([150, 150, 150, 255], (y * SIZE + x) * 4)
  }
  if (line) for (let i = 0; i <= 1000; i++) {
    const x = line[0][0] + ((line[1][0] - line[0][0]) * i) / 1000, y = Math.round(line[0][1] + ((line[1][1] - line[0][1]) * i) / 1000)
    for (const dx of [-1, 0, 1]) {
      const at = (y * SIZE + Math.round(x) + dx) * 4
      if (data[at + 3]) data.fill(150 - contrast, at, at + 3)
    }
  }
  return { data, width: SIZE, height: SIZE }
}
/** Collar, right sleeve down to a cuff, hem, and the same back up. */
export const straight: Point[] = [[205, 80], [295, 80], [375, 130], [430, 370], [380, 380], [340, 210], [340, 420], [160, 420], [160, 210], [120, 380], [70, 370], [125, 130]]
