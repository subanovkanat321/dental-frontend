/** Шкала VITA и отбеленные. Цвет плашки — ориентир глазу, как на бумажной шкале, а не замер: экраны показывают по-разному. */
export const SHADES: [string, string][] = [
  ['A1', '#F2E7D0'], ['A2', '#EBDBBB'], ['A3', '#E2CCA2'], ['A3.5', '#D8BB89'], ['A4', '#C9A671'],
  ['B1', '#F3EBD5'], ['B2', '#ECDFBB'], ['B3', '#DFC795'], ['B4', '#D5B87C'],
  ['C1', '#E4DAC4'], ['C2', '#D7C8AA'], ['C3', '#C8B693'], ['C4', '#B59F79'],
  ['D2', '#E5D6BB'], ['D3', '#DBC6A4'], ['D4', '#D2BD93'],
  ['BL1', '#FAF8F2'], ['BL2', '#F7F3E9'], ['BL3', '#F4EEE0'], ['BL4', '#F0E8D7'],
]

/** Цвет эмали по тексту наряда: «A2», «а2 (vita)», «A2/A3» — первый названный. Не узнали («по образцу») — null. */
export function shadeColor(text: string | null | undefined): string | null {
  // Врач пишет и русскими буквами: «А2», «В1», «С2» выглядят так же
  const plain = (text ?? '').toUpperCase().replace(/А/g, 'A').replace(/В/g, 'B').replace(/С/g, 'C').replace(/,/g, '.')
  const code = plain.match(/(^|[^A-Z])((?:BL|[A-D]) ?[1-4](?:\.5)?)(?!\.?\d)/)?.[2]?.replace(' ', '')
  return SHADES.find(([name]) => name === code)?.[1] ?? null
}
