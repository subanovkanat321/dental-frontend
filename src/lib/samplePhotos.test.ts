import { doctorArt, guessGender, hashSeed } from './doctorArt'
import { photoAlt, samplePhotos, SAMPLES, sitePhotos } from './samplePhotos'

test('правило: хоть одно своё фото — только свои; своих нет — все примеры', () => {
  const own = [{ id: 1, url: '/web/clinic-photos/1', caption: 'Холл' }]
  expect(sitePhotos(own, 'ru')).toEqual({ photos: own, sample: false })
  for (const none of [undefined, null, []]) {
    const r = sitePhotos(none, 'ru')
    expect(r.sample).toBe(true)
    expect(r.photos).toHaveLength(SAMPLES.length)
    expect(r.photos.every((p) => p.sample)).toBe(true)
  }
})

test('примеры: подписи на языке страницы, детской клинике детский уголок — вторым; alt — «Пример фото стоматологии»', () => {
  expect(samplePhotos('ky')[0]!.caption).toBe('Дарылоо кабинети')
  expect(samplePhotos('ru', true).map((p) => p.caption).slice(0, 2)).toEqual(['Кабинет лечения', 'Детский уголок'])
  expect(photoAlt(samplePhotos('ru')[0]!, 'ru')).toBe('Пример фото стоматологии: Кабинет лечения')
  expect(photoAlt({ id: 1, url: '/x', caption: null }, 'ru', 'Фото 1 из 2')).toBe('Фото 1 из 2')
})

test('рисунок врача: детерминированно по id (или имени), причёска по окончанию фамилии', () => {
  expect(doctorArt({ id: 7, fullName: 'Нурия Тестова' })).toEqual(doctorArt({ id: 7, fullName: 'Нурия Тестова' }))
  expect(doctorArt({ fullName: 'Нурия Тестова' })).toEqual(doctorArt({ fullName: 'Нурия Тестова' }))
  expect(hashSeed('abc')).toBe(hashSeed('abc'))
  expect(guessGender('Айгерим Тестова')).toBe('f')
  expect(guessGender('Айпери Тест кызы')).toBe('f')
  expect(guessGender('Бакыт Тестов')).toBe('m')
  expect(guessGender('Эрлан Тест уулу')).toBe('m')
  expect(guessGender('Айжан')).toBe('x')
  expect(['long', 'bun', 'bob', 'scarf']).toContain(doctorArt({ id: 1, fullName: 'Айгерим Тестова' }).hair)
  expect(['short', 'quiff', 'beard', 'glasses']).toContain(doctorArt({ id: 1, fullName: 'Бакыт Тестов' }).hair)
  // У разных врачей — разные рисунки (не один на всех)
  const variants = new Set(Array.from({ length: 12 }, (_, i) => doctorArt({ id: i + 1, fullName: 'Айгерим Тестова' }).hair))
  expect(variants.size).toBeGreaterThan(1)
})
