import { expect, test } from 'vitest'
import { fromRow, toRow } from './rows'

test('database names become app names and back, leaving nested photos alone', () => {
  const row = { image_path: 'a', alt_photo: { imagePath: 'b' }, deleted_at: null }
  expect(fromRow(row)).toEqual({ imagePath: 'a', altPhoto: { imagePath: 'b' }, deletedAt: null })
  expect(toRow(fromRow(row))).toEqual(row)
})
