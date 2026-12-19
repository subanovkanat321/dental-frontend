import { ligatureHex } from './bracesColors'

test('цвет резиночек по слову врача', () => {
  expect(ligatureHex('синие')).toBeTruthy()
  expect(ligatureHex('розовые')).not.toBe(ligatureHex('синие'))
})

test('«розовые, синие» → первый по тексту (розовый), а не по порядку списка', () => {
  expect(ligatureHex('розовые, синие')).toBe(ligatureHex('розовые'))
  expect(ligatureHex('красные, серые')).toBe(ligatureHex('красные'))
})
