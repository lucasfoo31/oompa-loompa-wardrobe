import { expect, test } from 'vitest'
import { promptFor } from './prompts'
import { COLORS, ITEM_TYPES } from './types'

test('every kind of clothes gets its own instruction, and all of them ask for the same clean picture', () => {
  const all = ITEM_TYPES.map((type) => promptFor(type, null))
  expect(new Set(all).size).toBe(ITEM_TYPES.length)
  for (const text of [...all, promptFor(null, null)]) {
    expect(text).toMatch(/#3FA34D/)
    expect(text).toMatch(/Do not add, remove or invent/)
    expect(text).toMatch(/no person/)
    expect(text.length).toBeLessThan(1600)
  }
})
test('says the true color, so a yellow lamp does not decide it', () => {
  expect(promptFor('bottom', 'blue')).toMatch(/true color is blue/i)
  expect(promptFor('top', 'multicolor')).not.toMatch(/true color is/i)
})
test('green clothes are put on pink, or they would disappear with the background', () => {
  for (const color of COLORS) expect(promptFor('jumper', color).includes('#FF4FA3')).toBe(color === 'green')
  // Nobody has to choose a color first: then Gemini looks for itself.
  expect(promptFor(null, null)).toMatch(/only if the clothing itself is green.*#FF4FA3/i)
  expect(promptFor('jumper', 'green')).not.toMatch(/#3FA34D/)
})
test('puffers stay puffy and shoes are a pair', () => {
  expect(promptFor('jacket', null)).toMatch(/puffy/)
  expect(promptFor('shoes', null)).toMatch(/both shoes/i)
})
