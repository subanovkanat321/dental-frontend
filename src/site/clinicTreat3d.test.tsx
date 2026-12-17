import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import { server } from '../test/server'
import { waitForSlow } from '../test/wait'
import { ClinicTreat3d } from './ClinicTreat3d'
import type { Estimate } from './PriceHonesty'
import type { ClinicPage } from './web'

/** «Лечение в 3D» на сайте клиники (2026-12-17): только лечение из прайса клиники, цена — её же. Клиника вымышленная. */
type Service = ClinicPage['services'][number]
const svc = (name: string, group: Service['group'], priceSom = 1000): Service => ({ name, durationMinutes: 30, priceSom, group })
const page = (services: Service[]): ClinicPage => ({
  name: 'Улыбка Тест', city: 'Бишкек', address: 'ул. Тестовая 1', phones: ['996555000111'], settingUp: false, bookingUrl: '/c/test1#book',
  doctors: [], services, reviews: [],
} as unknown as ClinicPage)
const implantEstimate: Estimate = {
  slug: 'implant', title: 'Имплант под ключ', pricesUrl: '/prices/implant', totalSom: 52000, steps: [], missing: [], note: '', disclaimer: '',
}

it('shows only treatments the clinic offers, with its own prices', async () => {
  server.use(http.get('*/web/prices/clinic/*', () => HttpResponse.json([implantEstimate])))
  render(<ClinicTreat3d d={page([svc('Лечение кариеса', 'THERAPY', 3000), svc('Имплант Osstem', 'IMPLANTS', 45000)])} code="test1" lang="ru" onBook={() => {}} />)
  expect(screen.getByRole('heading', { name: 'Посмотрите, как лечат зуб' })).toBeInTheDocument()
  expect(screen.getByRole('tab', { name: 'Кариес и пломба' })).toHaveAttribute('aria-selected', 'true')
  expect(screen.getByRole('tab', { name: 'Лечение каналов' })).toBeInTheDocument()
  // Протезирования в прайсе нет — коронки нет
  expect(screen.queryByRole('tab', { name: 'Коронка' })).not.toBeInTheDocument()
  expect(screen.getByText('от 3 000 сом')).toBeInTheDocument()
  await userEvent.click(screen.getByRole('tab', { name: 'Имплант' }))
  // Цена импланта — «всё лечение» по этапам (тот же расчёт, что в «Ценах»)
  await waitForSlow(() => expect(screen.getByText('≈ 52 000 сом за всё лечение')).toBeInTheDocument())
  expect(screen.getByRole('button', { name: 'Записаться' })).toBeInTheDocument()
})

it('is hidden when the clinic has none of these treatments', () => {
  const { container } = render(<ClinicTreat3d d={page([svc('Брекеты', 'ORTHODONTICS')])} code="test1" lang="ky" onBook={null} />)
  expect(container).toBeEmptyDOMElement()
})
