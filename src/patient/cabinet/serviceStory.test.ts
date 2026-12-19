import { storyOf } from './serviceStory'

test('услуга визита → сцена 3D', () => {
  expect(storyOf('Профессиональная гигиена полости рта')).toBe('clean')
  expect(storyOf('Ультразвуковая чистка зубов')).toBe('clean')
  expect(storyOf('Отбеливание ZOOM')).toBe('whiten')
  expect(storyOf('Герметизация фиссур')).toBe('sealant')
  expect(storyOf('Установка импланта')).toBe('implant')
  expect(storyOf('Виниры на передние зубы')).toBe('veneer')
  expect(storyOf('Коронка на имплант')).toBeNull()
  expect(storyOf('Удаление зуба')).toBe('extract')
  expect(storyOf('Удаление нерва')).toBeNull()
  expect(storyOf('Удаление зубных отложений')).toBe('clean')
  expect(storyOf('Удаление коронки')).toBeNull()
  expect(storyOf('Лечение фиссурного кариеса')).toBeNull()
  expect(storyOf('Эстетическая реставрация зуба')).toBeNull()
  expect(storyOf('Пломба')).toBeNull()
  expect(storyOf(undefined)).toBeNull()
})
