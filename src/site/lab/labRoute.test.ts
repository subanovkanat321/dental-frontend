import { isCabinet, labRoute, ordersHref } from './labRoute'

/** Адреса кабинета лаборатории: всё после «#/». */
const route = (hash: string) => {
  const { query, ...rest } = labRoute(hash)
  return { ...rest, query: query.toString() }
}

test('Раздел, запись и форма — из адреса; незнакомое — «Сегодня»', () => {
  expect(route('')).toEqual({ page: 'home', query: '' })
  expect(route('#/')).toEqual({ page: 'home', query: '' })
  expect(route('#/orders?show=late&q=36')).toEqual({ page: 'orders', query: 'show=late&q=36' })
  expect(route('#/orders/new?like=9')).toEqual({ page: 'orders', kind: 'new', query: 'like=9' })
  expect(route('#/orders/own/9')).toEqual({ page: 'orders', kind: 'own', id: 9, edit: false, blank: false, prices: false, query: '' })
  expect(route('#/orders/own/9/edit')).toEqual({ page: 'orders', kind: 'own', id: 9, edit: true, blank: false, prices: false, query: '' })
  expect(route('#/orders/own/9/blank')).toEqual({ page: 'orders', kind: 'own', id: 9, edit: false, blank: true, prices: false, query: '' })
  expect(route('#/clinics/own/3/prices')).toMatchObject({ page: 'clinics', kind: 'own', id: 3, prices: true })
  expect(route('#/orders/tish/5/12')).toEqual({ page: 'orders', kind: 'tish', id: 5, number: 12, blank: false, query: '' })
  expect(route('#/orders/tish/5/12/blank')).toEqual({ page: 'orders', kind: 'tish', id: 5, number: 12, blank: true, query: '' })
  expect(route('#/clinics/tish/5')).toEqual({ page: 'clinics', kind: 'tish', id: 5, number: undefined, blank: false, query: '' })
  expect(route('#/team/7')).toEqual({ page: 'team', id: 7, query: '' })
  expect(route('#/page/preview')).toEqual({ page: 'page', kind: 'preview', query: '' })
  expect(route('#/whatever')).toEqual({ page: 'home', query: '' })
})

test('Не номер в адресе — раздел без записи, а не ошибка', () => {
  expect(route('#/orders/own/abc')).toEqual({ page: 'orders', query: '' })
  expect(route('#/orders/tish/1e5/2')).toEqual({ page: 'orders', query: '' })
  expect(route('#/team/-1')).toEqual({ page: 'team', query: '' })
})

test('Пустые фильтры в адрес не попадают', () => {
  expect(ordersHref()).toBe('#/orders')
  expect(ordersHref({ show: 'late', clinic: undefined, q: '' })).toBe('#/orders?show=late')
  expect(ordersHref({ tech: 'Азамат', view: 'week' })).toBe(`#/orders?tech=${encodeURIComponent('Азамат')}&view=week`)
})

test('Кабинет — пустой адрес или «#/…»; с секретом — страница по ссылке', () => {
  for (const hash of ['', '#', '#/', '#/orders']) expect(isCabinet(hash)).toBe(true)
  for (const hash of ['#abc', '#all.abc', '#c.abc']) expect(isCabinet(hash)).toBe(false)
})
