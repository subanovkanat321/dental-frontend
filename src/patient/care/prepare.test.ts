import { prepKeys, prepKind } from './prepare'
import { CARE_TEXTS } from './texts'

test('вид приёма по названию услуги', () => {
  expect(prepKind('Удаление зуба')).toBe('surgery')
  expect(prepKind('Установка брекетов')).toBe('ortho')
  expect(prepKind('Профессиональная гигиена')).toBe('clean')
  expect(prepKind('Консультация')).toBe('exam')
  expect(prepKind('Лечение кариеса')).toBe('general')
  expect(prepKind(null)).toBe('general')
})

test('у каждого совета есть текст на русском и кыргызском', () => {
  for (const kind of ['surgery', 'ortho', 'clean', 'exam', 'general'] as const) {
    for (const k of prepKeys(kind)) {
      expect(CARE_TEXTS.ru[k], k).toBeTruthy()
      expect(CARE_TEXTS.ky[k], k).toBeTruthy()
    }
  }
})
