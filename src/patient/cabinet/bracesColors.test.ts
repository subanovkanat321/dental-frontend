import { ligatureHex } from './bracesColors'

test('цвет резиночек по слову врача', () => {
  expect(ligatureHex('синие')).toBeTruthy()
  expect(ligatureHex('розовые')).not.toBe(ligatureHex('синие'))
})
