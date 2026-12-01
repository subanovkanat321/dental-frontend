import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { me, renderApp } from '../test/fixtures'
import { server } from '../test/server'
import { caseName, caseText, type ClinicCase } from './clinicCase'

const owner = { ...me, owner: true, platform: true }
const clinic = {
  id: 2, name: 'Улыбка Тест', code: 'c2', doctors: 2, staff: 1, patients: 30, appointments: 40, health: 'OK', billing: { state: 'FREE' }, bookedWeek: 0, selfBooked30: 0, noShow30: 0, done30: 0, unmarked: 0, hidden: false, listed: true, settingUp: false, selfSignup: false, demo: false
} satisfies Schemas['PlatformServiceClinicRow']

/** Вымышленные цифры: за 3 месяца через Tish 48 новых пациентов, 112 приёмов, 386 000 сом. */
function sample(period: ClinicCase['period'] = 'QUARTER'): ClinicCase {
  return {
    clinicId: 2, name: 'Улыбка Тест', city: 'Бишкек', period, from: '2026-09-02', to: '2026-12-01', startedOn: '2026-06-10',
    fromTish: {
      newPatients: period === 'MONTH' ? 17 : 48, allNewPatients: 70, came: 41, appointments: 130, visits: 112, revenueSom: 386000,
      channels: [
        { channel: 'SITE', newPatients: 20, came: 18, revenueSom: 170000 },
        { channel: 'BOT', newPatients: 15, came: 13, revenueSom: 120000 },
        { channel: 'TWOGIS', newPatients: 8, came: 6, revenueSom: 60000 },
        { channel: 'REFERRAL', newPatients: 5, came: 4, revenueSom: 36000 },
      ],
    },
    work: { appointments: 540, visits: 470, selfBooked: 210, reminded: 400, remindedNoShow: 16, notReminded: 140, notRemindedNoShow: 17, confirmed: 304 },
    returned: { patients: 9, revenueSom: 54000, invited: 60, autoInvited: 40 },
  }
}

beforeEach(() => {
  window.location.hash = '/platform'
  server.use(
    http.get('*/web/config', () => HttpResponse.json({ botUsername: 'tish_test_bot' })),
    http.get('*/api/patient/me', () => HttpResponse.json(owner)),
    http.get('*/api/platform/clinics', () => HttpResponse.json([clinic])),
    http.get('*/api/platform/applications', () => HttpResponse.json([])),
    http.get('*/api/platform/agreements/statuses', () => HttpResponse.json({})),
    http.get('*/api/platform/pay-requests', () => HttpResponse.json([])),
    http.get('*/api/platform/clinics/:id/agreement', () => HttpResponse.json({ scans: [] })),
    http.get('*/api/platform/clinics/:id/plan', () => HttpResponse.json({
      billing: { state: 'FREE' }, doctors: 2, tariff: { name: 'Клиника', monthSom: 3490, yearSom: 34900 }, payments: [],
    } satisfies Schemas['ClinicPaymentsPlan'])),
  )
})
afterEach(() => {
  window.location.hash = ''
})

test('текст для WhatsApp: 3–6 строк, только итоги; «Скрыть название» — «Стоматология в Бишкеке»', () => {
  const text = caseText(sample(), true)
  const lines = text.split('\n')
  expect(lines.length).toBeGreaterThanOrEqual(3)
  expect(lines.length).toBeLessThanOrEqual(6)
  expect(lines[0]).toMatch(/^Стоматология в Бишкеке · за 3 месяца/)
  expect(lines[1]?.replace(/\s/g, ' ')).toBe('За 3 месяца через Tish: 48 новых пациентов, 112 приёмов, 386 000 сом выручки.')
  expect(text).toContain('Откуда: Сайт клиники — 20, Чат бота — 15, 2ГИС — 8, Приведи друга — 5.')
  expect(text).toContain('Напоминания: не пришли 4% (без напоминания — 12%), «Приду» ответили 76%.')
  expect(text).not.toContain('Улыбка Тест')
  expect(caseText(sample(), false)).toMatch(/^Улыбка Тест · /)
  expect(caseName({ name: 'X' }, true)).toBe('Стоматология')
})

test('владелец: «📊 Кейс клиники» — лист с цифрами, период, скрыть название, скопировать текстом', async () => {
  const asked: string[] = []
  server.use(http.get('*/api/platform/clinics/2/case', ({ request }) => {
    const period = (new URL(request.url).searchParams.get('period') ?? 'MONTH') as ClinicCase['period']
    asked.push(period)
    return HttpResponse.json(sample(period))
  }))
  const user = userEvent.setup()
  // userEvent ставит свой буфер обмена — подменяем после него
  const writeText = vi.fn().mockResolvedValue(undefined)
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
  renderApp()
  await user.click(await screen.findByRole('button', { name: 'Улыбка Тест' }))
  const panel = await screen.findByRole('complementary', { name: 'Клиника на платформе' })
  await user.click(within(within(panel).getByRole('region', { name: 'Кейс клиники' })).getByRole('button', { name: '📊 Кейс клиники' }))

  const sheet = await screen.findByRole('dialog', { name: 'Кейс клиники' })
  expect(await within(sheet).findByRole('heading', { name: 'Улыбка Тест' })).toBeInTheDocument()
  expect(asked).toEqual(['QUARTER'])
  expect(within(sheet).getByText('386 000 сом')).toBeInTheDocument()
  expect(within(sheet).getByText('Сайт клиники')).toBeInTheDocument()
  expect(within(sheet).getByText(/Только итоговые цифры/)).toBeInTheDocument()

  await user.click(within(sheet).getByRole('checkbox', { name: 'Скрыть название' }))
  expect(within(sheet).getByRole('heading', { name: 'Стоматология в Бишкеке' })).toBeInTheDocument()
  expect(within(sheet).queryByText('Улыбка Тест')).not.toBeInTheDocument()

  await user.click(within(sheet).getByRole('button', { name: '📋 Скопировать текстом' }))
  expect(writeText).toHaveBeenCalledWith(expect.stringContaining('Стоматология в Бишкеке · за 3 месяца'))
  expect(await within(sheet).findByRole('status')).toHaveTextContent('Скопировано')

  await user.click(within(sheet).getByRole('button', { name: 'Месяц' }))
  expect(await within(sheet).findByText('17')).toBeInTheDocument()
  expect(asked).toEqual(['QUARTER', 'MONTH'])

  await user.click(within(sheet).getByRole('button', { name: 'Закрыть' }))
  expect(screen.queryByRole('dialog', { name: 'Кейс клиники' })).not.toBeInTheDocument()
})

test('менеджер платформы кнопки кейса не видит', async () => {
  server.use(http.get('*/api/patient/me', () => HttpResponse.json({ ...me, owner: false, platform: true })))
  const user = userEvent.setup()
  renderApp()
  await user.click(await screen.findByRole('button', { name: 'Улыбка Тест' }))
  const panel = await screen.findByRole('complementary', { name: 'Клиника на платформе' })
  expect(within(panel).queryByRole('region', { name: 'Кейс клиники' })).not.toBeInTheDocument()
})
