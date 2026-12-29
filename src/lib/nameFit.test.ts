import { nameFit } from './nameFit'

test('имя из двух слов: строка — слово, размер — по самому длинному', () => {
  const { word, two } = nameFit('Терапевтова Айжан')
  expect(two).toBeCloseTo(word)
  expect(nameFit('Врач').two).toBeCloseTo(nameFit('Врач').word)
})

test('широкие буквы шире: «Шамшиева» требует больше места, чем «Токтоева» той же длины', () => {
  expect(nameFit('Шамшиева').word).toBeGreaterThan(nameFit('Токтоева').word)
})

test('с отчеством: перенос там, где обе строки короче, и он шире любого слова', () => {
  const { word, two } = nameFit('Эргешова Айнура Маратовна')
  expect(two).toBeGreaterThan(word)
  // «Эргешова Айнура / Маратовна» короче, чем «Эргешова / Айнура Маратовна»
  expect(two).toBeLessThan(nameFit('Айнура Маратовна').word + nameFit('Маратовна').word)
})

test('двойная фамилия переносится по дефису', () => {
  expect(nameFit('Токтогулова-Асанова').word).toBeLessThan(nameFit('ТоктогуловаАсанова').word)
})
