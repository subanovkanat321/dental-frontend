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

test('Переделка — своими словами; по-кыргызски — тоже', () => {
  expect(orderMessage('ru', 'Проба-Лаб', labOrder({ rework: true }), 'IN_WORK')).toContain('Взяли на переделку.')
  expect(orderMessage('ky', 'Проба-Лаб', labOrder(), 'DONE')).toContain('Жумуш даяр, алып кетсеңиз болот.')
})
