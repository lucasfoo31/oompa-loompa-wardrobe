import type { Color, ItemType } from './types'

/** What matters for each kind of clothes. The rest is the same for all. */
const ABOUT: Record<ItemType, string> = {
  top: 'It is a top. Keep its collar or neckline, sleeve length, width and length in proportion to each other, stitching and hem. Buttons closed, sleeves spread out evenly. A label inside the neck stays, without readable text.',
  jumper: 'It is a jumper or hoodie. Keep the knit or fabric, neckline or hood, cords, zip, pockets and ribbed edges. Zip closed, hood lying flat behind the neck, arms straight down beside the body at the same slight angle.',
  bottom: 'It is a pair of trousers, shorts or a skirt. Keep the leg shape and width, waistband, belt loops, button, pockets, seams, wash and fades, and hems, also raw or frayed ones. Legs straight, with a small gap between them.',
  dress: 'It is a dress. Keep the neckline, straps or sleeves, waist, length, folds that are sewn in, and hem. Skirt spread out evenly.',
  jacket: 'It is a jacket or coat. Keep the collar or hood, zip or buttons, pockets, seams, lining and cuffs. Closed, arms straight down beside the body at the same slight angle. If it is padded it stays as puffy as it is, not ironed flat.',
  shoes: 'It is a pair of shoes. Show both shoes together, from the side and slightly from above, clean. Keep the exact model, sole, laces, stitching and materials.',
  bag: 'It is a bag. Show it upright from the front, straps arranged neatly. Keep its shape, straps, buckles, zips and materials.',
  sunglasses: 'It is a pair of glasses. Show it open, straight from the front. Keep the frame, lens color and hinges, without reflections of a room.',
  hat: 'It is a hat or cap. Show it from the front and slightly from the side. Keep its shape, brim, stitching and embroidery.',
  jewellery: 'It is a piece of jewellery. Show it hanging or lying neatly, untangled. Keep the exact links, stones, pendant and metal color.',
  watch: 'It is a watch. Show it upright from the front, strap closed or lying straight. Keep the exact dial, hands, numbers, case and strap.',
  belt: 'It is a belt. Show it neatly rolled or lying straight. Keep the buckle, holes, stitching and leather.',
  scarf: 'It is a scarf. Show it neatly folded lengthwise. Keep the fabric, pattern, edges and fringes.',
  other: 'Show it from its most usual side. Keep its exact shape, materials and details.',
}

/** What to ask an AI, so that a photo of someone's own clothes becomes a shop picture the app can cut out by itself. */
export function promptFor(type: ItemType | null, color: Color | null): string {
  const back = color === 'green' ? 'pink (#FF4FA3)' : 'green (#3FA34D)'
  const unless = color ? '' : ' Only if the clothing itself is green, use flat solid pink (#FF4FA3) instead.'
  return [
    'Edit this photo of my real piece of clothing into a professional online-store product picture.',
    type ? ABOUT[type] : 'Zips and buttons closed.',
    'Show the exact same piece, laid flat, freshly ironed, straight from the front with no camera tilt, symmetrical. Remove all creases, shadows, lamp light and the floor.',
    `Keep the same shape, proportions, fabric and details.${color && color !== 'multicolor' ? ` Its true color is ${color}; the light in my photo may be wrong.` : ' Keep its true colors.'}`,
    'Logos, prints and words stay exactly as they are, letter by letter. Do not add, remove or invent anything.',
    `Soft, even studio light. Background: one flat solid ${back} without any shadow.${unless}`,
    'The whole piece visible with a small margin, nothing else in the picture: no person, no hanger, no text. Portrait format 3:4.',
  ].join(' ')
}
