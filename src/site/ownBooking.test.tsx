import { render, screen } from '@testing-library/react'

import { ClinicBooking } from './ClinicBooking'
import { PriceRow } from './Prices'
import type { Schemas } from '../api/client'

/**
 * Клиника со своей CRM и записью на своём сайте (V439): «Записаться» ведёт на её сайт в новой вкладке, без формы и бота
 * Tish и без шагов «бот напомнит». Данные вымышленные.
 */
const OWN = 'https://smile-test.kg/zapis?utm_source=tish.kg&utm_medium=referral'

test('блок «Записаться онлайн» — кнопка на сайт клиники, без шагов про бота и без заявки', () => {
  render(<ClinicBooking lang="ru" bookingUrl={null} telegramUrl={null} ownBookingUrl={OWN} settingUp={false} onBook={() => {}} />)
  const link = screen.getByRole('link', { name: /Записаться на сайте клиники/ })
  expect(link).toHaveAttribute('href', OWN)
  expect(link).toHaveAttribute('target', '_blank')
  expect(screen.queryByText(/бот напомнит/)).toBeNull()
  expect(screen.queryByRole('button', { name: /Подберите мне время/ })).toBeNull()
})

test('без своей ссылки — как раньше: заявка «Подберите мне время»', () => {
  render(<ClinicBooking lang="ky" bookingUrl={null} telegramUrl={null} ownBookingUrl={null} settingUp={false} onBook={() => {}} />)
  expect(screen.queryByRole('link', { name: /сайтында жазылуу/ })).toBeNull()
  expect(screen.getByRole('button', { name: /Мага убакыт тандап бериңиз/ })).toBeInTheDocument()
})

test('страница цен: «Записаться» у такой клиники — на её сайт в новой вкладке', () => {
  const clinic: Schemas['PricePagesClinic'] = {
    name: 'Улыбка-тест', pageUrl: '/c/smile1', priceSom: 1500, services: [{ name: 'Удаление зуба', priceSom: 1500 }],
    rating: { count: 0 }, ownBookingUrl: OWN,
  }
  render(<ul><PriceRow clinic={clinic} showCity={false} /></ul>)
  const book = screen.getByRole('link', { name: 'Записаться' })
  expect(book).toHaveAttribute('href', OWN)
  expect(book).toHaveAttribute('target', '_blank')
})
