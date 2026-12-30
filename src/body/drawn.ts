import type { P2 } from './outline'

/** Drawn outlines for tests: right half only, from the top middle down to the bottom middle. */
export const HALVES = {
  tee: [[0, 12], [80, 0], [175, 40], [330, 160], [268, 250], [215, 205], [212, 560], [0, 566]],
  longSleeve: [[0, 12], [78, 0], [180, 45], [265, 180], [330, 540], [262, 556], [205, 230], [208, 580], [0, 586]],
  /** The way shops lay a jumper down: the sleeves hang beside the body, and only a notch at the hem shows where they end. */
  hanging: [[0, 12], [78, 0], [180, 45], [262, 180], [300, 420], [290, 566], [222, 570], [212, 515], [208, 548], [0, 552]],
  /** The same with sleeves that reach well below the hem. */
  longHanging: [[0, 12], [78, 0], [180, 45], [240, 160], [325, 600], [258, 622], [206, 505], [204, 532], [0, 538]],
  /** A hoodie laid down the same way, with its hood spread out above the shoulders. */
  hooded: [[0, 0], [92, 20], [130, 45], [128, 72], [172, 92], [240, 210], [310, 640], [250, 660], [186, 540], [184, 566], [0, 570]],
  /** Short in the body, with sleeves that reach far below the hem. */
  cropped: [[0, 12], [78, 0], [180, 45], [240, 160], [300, 600], [240, 610], [180, 420], [178, 445], [60, 446], [0, 440]],
  /** A jacket with its sleeves spread out and a wide collar that stands up. */
  collared: [[0, 4], [88, 0], [84, 52], [180, 84], [265, 200], [330, 540], [262, 556], [205, 262], [208, 580], [0, 586]],
  /** A long top without sleeves, slit at the sides so that its hem flares. */
  slit: [[0, 90], [62, 88], [80, 0], [128, 12], [122, 100], [175, 190], [182, 640], [196, 758], [130, 655], [108, 760], [0, 764]],
  /** The same, longer, so that its armholes are small beside its length. */
  longSlit: [[0, 90], [62, 88], [80, 0], [128, 12], [130, 100], [175, 190], [182, 740], [196, 858], [130, 755], [108, 860], [0, 864]],
  /** A T-shirt whose short sleeves lie against the body, so that no underarm shows. */
  closedTee: [[0, 12], [80, 0], [175, 40], [330, 160], [214, 262], [212, 560], [0, 566]],
  /** A buttoned shirt: hanging sleeves, and a tail that curves down in the middle. */
  shirtTail: [[0, 14], [78, 0], [180, 45], [262, 180], [300, 420], [296, 572], [226, 575], [212, 446], [206, 560], [120, 600], [0, 604]],
  /** A hoodie whose hood stands up above the neck. */
  hoodUp: [[0, 0], [52, 18], [86, 72], [92, 168], [150, 190], [196, 238], [236, 480], [250, 690], [196, 705], [168, 590], [166, 636], [0, 640]],
  vest: [[0, 90], [62, 88], [80, 0], [128, 12], [122, 100], [175, 190], [180, 560], [0, 566]],
  trousers: [[0, 4], [135, 0], [188, 150], [215, 760], [70, 764], [6, 230], [0, 225]],
  shorts: [[0, 4], [130, 0], [185, 330], [40, 340], [6, 230], [0, 225]],
  skirt: [[0, 4], [90, 0], [130, 120], [190, 420], [0, 440]],
  dress: [[0, 40], [62, 0], [150, 30], [240, 130], [190, 190], [140, 160], [120, 330], [260, 860], [0, 880]],
  waistDress: [[0, 40], [62, 0], [150, 30], [215, 120], [172, 172], [150, 160], [126, 330], [270, 860], [0, 880]],
  slip: [[0, 110], [60, 60], [72, 0], [84, 0], [100, 80], [140, 170], [118, 330], [215, 900], [0, 915]],
  slim: [[0, 4], [122, 0], [178, 150], [92, 800], [40, 804], [6, 240], [0, 232]],
  longSkirt: [[0, 4], [95, 0], [145, 150], [235, 800], [0, 815]],
} satisfies Record<string, P2[]>

export function whole(half: P2[], change: (p: P2, left: boolean) => P2 = (p) => p): P2[] {
  const left = half.filter(([x]) => x > 0).map(([x, y]) => change([-x, y], true)).reverse()
  return [...half.map((p) => change(p, false)), ...left]
}

/** Paints an outline into a mask, turned by `tilt` degrees. */
export function paint(points: P2[], tilt = 0): { mask: Uint8Array; width: number; height: number; at: (p: P2) => P2 } {
  const width = 900, height = 1100, a = (tilt * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a)
  const at = ([x, y]: P2): P2 => [450 + x * c - (y - 400) * s, 520 + x * s + (y - 400) * c]
  const poly = points.map(at), mask = new Uint8Array(width * height)
  for (let y = 0; y < height; y++) {
    const cross = poly.flatMap(([ax, ay], i) => { const [bx, by] = poly[(i + 1) % poly.length]; return ay > y !== by > y ? [ax + ((y - ay) / (by - ay)) * (bx - ax)] : [] }).sort((p, q) => p - q)
    for (let k = 0; k + 1 < cross.length; k += 2) for (let x = Math.ceil(cross[k]); x < cross[k + 1]; x++) mask[y * width + x] = 1
  }
  return { mask, width, height, at }
}
