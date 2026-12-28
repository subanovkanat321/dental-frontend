import { dropLabInvite, keepLabInvite, labInvite } from './labInvite'
import { daysText, fromDays, fromSom, labAbout, labCodeOf, labFastest, labFrom, labTitle, type LabPrice } from './labSite'
import { plain } from '../test/lab'

const price = (name: string, priceSom?: number, days?: number, per: LabPrice['per'] = 'UNIT'): LabPrice => ({ name, priceSom, days, per })

afterEach(() => localStorage.clear())

test('Код лаборатории — из адреса страницы; чужой адрес — нет', () => {
  expect(labCodeOf('/lab/dent-art')).toBe('dent-art')
  expect(labCodeOf('/lab/dent-art/')).toBe('dent-art')
  for (const path of ['/lab', '/lab/', '/lab/Дент', '/lab/a/b', '/c/dent-art']) expect(labCodeOf(path)).toBeNull()
})

test('Заголовок — как у сервера: «лаборатория» дважды не пишем, город — в предложном', () => {
  expect(labTitle('Дент-Арт', 'Бишкек')).toBe('Зуботехническая лаборатория «Дент-Арт» в Бишкеке — цены и фото работ')
  expect(labTitle('Лаборатория Проба', null)).toBe('Лаборатория Проба — цены и фото работ')
  expect(labTitle('Дент-Арт', 'Ош', 'ky')).toBe('Дент-Арт, Ош — иштердин баалары жана сүрөттөрү')
})

test('«О лаборатории» без своего текста — только то, что она указала сама', () => {
  const names = ['Коронка циркониевая', 'Мост', 'Капа']
  const prices = names.map((name) => price(name))
  expect(labAbout({ city: 'Ош', prices }, 'ru')).toBe('Зуботехническая лаборатория в Оше. Делаем: коронка циркониевая, мост и капа. Клиника в любой момент видит по ссылке, что с её работой.')
  expect(labAbout({ prices: [] }, 'ru')).toBe('Зуботехническая лаборатория. Клиника в любой момент видит по ссылке, что с её работой.')
  expect(labAbout({ city: 'Ош', prices: [...prices, ...prices] }, 'ru')).toContain(' и другое.')
})

test('Самое дешёвое и самое быстрое; без цен и сроков — ничего; слова — в нужной форме', () => {
  const prices = [price('Коронка', 9000, 5), price('Ложка', 800, 1), price('Шаблон'), price('Подарок', 0)]
  expect([labFrom(prices), labFastest(prices)]).toEqual([800, 1])
  expect([labFrom([price('Шаблон')]), labFastest([price('Шаблон')])]).toEqual([null, null])
  expect([1, 2, 5, 21].map((n) => fromDays(n, 'ru'))).toEqual(['от 1 дня', 'от 2 дней', 'от 5 дней', 'от 21 дня'])
  expect([1, 3, 5].map((n) => daysText(n, 'ru'))).toEqual(['1 день', '3 дня', '5 дней'])
  expect([plain(fromSom(9000, 'ru')), plain(fromSom(9000, 'ky')), fromDays(5, 'ky')]).toEqual(['от 9 000 сом', '9 000 сомдон баштап', '5 күндөн баштап'])
})

test('Приглашение помнит страницу или ссылку лаборатории месяц; чужая запись — не приглашение', () => {
  const now = Date.parse('2026-11-11T06:00:00Z'), day = 24 * 60 * 60_000
  keepLabInvite({ code: 'dent-art' }, now)
  expect(labInvite(now + 29 * day)).toEqual({ code: 'dent-art' })
  expect(labInvite(now + 30 * day)).toBeNull()
  keepLabInvite({ token: 'a'.repeat(43) }, now)
  expect(labInvite(now)).toEqual({ token: 'a'.repeat(43) })
  for (const bad of ['{', '{"code":"dent-art"}', `{"code":"../x","at":${now}}`, `{"token":"abc","at":${now}}`]) {
    localStorage.setItem('lab.invite', bad)
    expect(labInvite(now)).toBeNull()
  }
  dropLabInvite()
  expect(localStorage.getItem('lab.invite')).toBeNull()
})
