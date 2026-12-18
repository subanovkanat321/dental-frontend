import { describe, expect, it } from 'vitest'
import { readDeepLink } from '../lib/deepLink'
import { timeOf } from '../lib/time'

describe('QR прихода', () => {
  it('ссылка ?checkin= открывает «Мой заработок» с токеном, чужой формат не принимается', () => {
    const token = 'A'.repeat(24)
    expect(readDeepLink(`?checkin=${token}`)).toMatchObject({ page: 'cash', checkinToken: token })
    expect(readDeepLink('?checkin=short')?.checkinToken).toBeUndefined()
  })

  it('время прихода показываем по Бишкеку', () => {
    expect(timeOf('2026-12-18T03:05:00Z')).toBe('09:05')
  })
})

describe('экран «QR для прихода»', () => {
  it('руководитель открывает код у кассы и видит, кто уже пришёл', async () => {
    const { screen } = await import('@testing-library/react')
    const userEvent = (await import('@testing-library/user-event')).default
    const { http, HttpResponse } = await import('msw')
    const { me, renderApp, findSub } = await import('../test/fixtures')
    const { server } = await import('../test/server')
    window.location.hash = '/cash'
    server.use(
      http.get('*/api/patient/me', () => HttpResponse.json(me)),
      http.get('*/api/appointments/debts', () => HttpResponse.json([])),
      http.get('*/api/salaries', () => HttpResponse.json([])),
      http.get('*/api/salaries/timesheet/qr', () => HttpResponse.json({
        token: 'B'.repeat(24), secondsLeft: 30, today: [{ name: 'Айпери', arrivedAt: '2026-12-18T03:05:00Z' }],
      })),
    )
    const user = userEvent.setup()
    renderApp()
    await user.click(await findSub('Зарплата'))
    await user.click(await screen.findByRole('button', { name: /QR для прихода/ }))
    expect(await screen.findByRole('img', { name: 'QR для отметки прихода' })).toHaveAttribute('data-link', expect.stringContaining('?checkin=' + 'B'.repeat(24)))
    expect(screen.getByRole('list', { name: 'Сегодня пришли' })).toHaveTextContent('Айпери 09:05')
    window.location.hash = ''
  })
})
