import { askText } from './labAskTexts'
import { soft } from './labName'

test('длинное слово на узкой карточке переносится по слогу, короткие остаются как были', () => {
  expect(soft('Коронка металлокерамическая, 36')).toBe('Коронка металло\u00ADкерамическая, 36')
  expect(soft('Индивидуальная ложка')).toBe('Индиви\u00ADдуальная ложка')
  expect(soft('Металлокаркас, винир E-max')).toBe('Металло\u00ADкаркас, винир E-max')
  expect(soft('Металл, модель')).toBe('Металл, модель')
})

test('ответ кончается сокращённым именем — точка одна', () => {
  expect(askText('ru')('making1', { who: 'Нурия А. ✓, Нурлан Т.' })).toMatch(/Нурлан Т\.$/)
  expect(askText('ru')('making1', { who: 'Азамат' })).toMatch(/Азамат\.$/)
})
