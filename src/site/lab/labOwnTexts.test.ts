import { LAB_TOKEN, labClient, labOrder, plain } from '../../test/lab'
import { billMessage, orderMessage } from './labOwnTexts'

const url = `https://tish.test/l#c.${LAB_TOKEN}`

test('Сообщения: срок — пока делают, сумма — когда готово и не оплачено; счёт — только по неоплаченным', () => {
  const accepted = plain(orderMessage('ru', 'Проба-Лаб', labOrder(), 'ACCEPTED', url))
  expect(accepted).toBe(`Здравствуйте! Это Проба-Лаб.\nЗаказ № 4: Коронка, 36, A2 (К-12). Приняли в работу.\nСрок — 10 февраля.\nВсе ваши работы у нас: ${url}`)
  expect(plain(orderMessage('ru', 'Проба-Лаб', labOrder(), 'DONE'))).toContain('Сумма — 6 000 сом.')
  expect(orderMessage('ru', 'Проба-Лаб', labOrder({ paidAt: '2026-11-10T05:00:00Z' }), 'SHIPPED')).not.toContain('Сумма')
  expect(plain(orderMessage('ru', 'Проба-Лаб', labOrder({ paidSom: 4000 }), 'DONE'))).toContain('Осталось оплатить — 2 000 сом.')
  const bill = plain(billMessage('ru', 'Проба-Лаб', [labOrder({ status: 'DONE' }), labOrder({ id: 10, number: 5 }), labOrder({ id: 11, number: 6, clientId: 8, status: 'DONE' })], labClient({ dueSom: 6000 })))
  expect(bill).toContain('№ 4 — Коронка')
  expect(bill).not.toMatch(/№ [56]/)
})

test('Несколько работ — строкой каждая; цены — когда готово, и итог рядом, даже если часть внесли', () => {
  const works = [{ work: 'Коронка', teeth: '36, 46', shade: 'A2', units: 2, unitSom: 6000 }, { work: 'Винир', teeth: '11', units: 1, unitSom: 8000 }]
  const order = labOrder({ works, priceSom: 20000, dueAt: '15:00:00' })
  expect(plain(orderMessage('ru', 'Проба-Лаб', order, 'IN_WORK'))).toBe('Здравствуйте! Это Проба-Лаб.\nЗаказ № 4 (К-12). Уже в работе.\n— Коронка, 36, 46, A2\n— Винир, 11\nСрок — 10 февраля, к 15:00.')
  expect(plain(orderMessage('ru', 'Проба-Лаб', { ...order, paidSom: 5000 }, 'DONE')).split('\n').slice(1)).toEqual(['Заказ № 4 (К-12). Работа готова, можно забирать.',
    '— Коронка, 36, 46, A2: 2 × 6 000 = 12 000 сом', '— Винир, 11: 8 000 сом', 'Сумма — 20 000 сом.', 'Осталось оплатить — 15 000 сом.'])
  // Одна работа в нескольких штуках — расчёт сразу в сумме
  expect(plain(orderMessage('ru', 'Проба-Лаб', labOrder({ works: [works[0]!], priceSom: 12000 }), 'DONE'))).toContain('Сумма — 2 × 6 000 = 12 000 сом.')
  expect(plain(billMessage('ru', 'Проба-Лаб', [{ ...order, status: 'DONE' }], labClient({ dueSom: 20000 })))).toContain('№ 4 — Коронка, 36, 46, A2; Винир, 11 (К-12): 20 000 сом')
})

test('Переделка — своими словами; по-кыргызски — тоже', () => {
  expect(orderMessage('ru', 'Проба-Лаб', labOrder({ rework: true }), 'IN_WORK')).toContain('Взяли на переделку.')
  expect(orderMessage('ky', 'Проба-Лаб', labOrder(), 'DONE')).toContain('Жумуш даяр, алып кетсеңиз болот.')
})
