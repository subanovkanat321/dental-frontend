import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { me, openItem, renderApp } from '../test/fixtures'
import { server } from '../test/server'

type Feed = Schemas['CalendarFeedControllerFeedView']

const URL_HTTPS = 'https://tish.test/web/calendar/AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA.ics'

type Overview = Schemas['CalendarFeedControllerOverview']

/** Фальшивый сервер лент: own — «Мои приёмы», clinic — «Вся клиника»; undefined — лента недоступна. */
function backend(initial: Feed | undefined, clinicInitial?: Feed, who = me) {
  const feeds: Overview = { own: initial, clinic: clinicInitial }
  const calls: string[] = []
  const routes = (base: string, key: 'own' | 'clinic', tag: string) => [
    http.post(`*${base}`, () => {
      calls.push(`${tag}rotate`)
      feeds[key] = { enabled: true, showPatientNames: feeds[key]?.showPatientNames ?? false, createdAt: '2026-11-03T05:00:00Z' }
      return HttpResponse.json({ ...feeds[key], httpsUrl: URL_HTTPS, webcalUrl: URL_HTTPS.replace('https://', 'webcal://') } satisfies Feed)
    }),
    http.put(`*${base}/names`, async ({ request }) => {
      const body = (await request.json()) as Schemas['CalendarFeedControllerNames']
      calls.push(`${tag}names:${body.showPatientNames}`)
      feeds[key] = { ...feeds[key]!, showPatientNames: body.showPatientNames }
      return HttpResponse.json(feeds[key])
    }),
    http.delete(`*${base}`, () => {
      calls.push(`${tag}off`)
      feeds[key] = { enabled: false, showPatientNames: false }
      return new HttpResponse(null, { status: 204 })
    }),
  ]
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(who)),
    http.get('*/api/calendar-feed/overview', () => HttpResponse.json(feeds)),
    ...routes('/api/calendar-feed/clinic', 'clinic', 'clinic:'),
    ...routes('/api/calendar-feed', 'own', ''),
  )
  return calls
}

afterEach(() => { window.location.hash = '' })

test('«Календарь в телефоне»: включить — ссылка один раз (https и webcal), инструкции для iPhone и Google', async () => {
  const calls = backend({ enabled: false, showPatientNames: false })
  renderApp()
  openItem('calendar')
  await userEvent.click(await screen.findByRole('button', { name: '📅 Включить календарь' }))

  expect(await screen.findByLabelText('Ссылка календаря')).toHaveTextContent(URL_HTTPS)
  expect(screen.getByRole('link', { name: 'Открыть в календаре' })).toHaveAttribute('href', URL_HTTPS.replace('https://', 'webcal://'))
  expect(screen.getByRole('heading', { name: 'Как подключить' }).parentElement).toHaveTextContent(/iPhone.*Google Календарь/)
  // Имена по умолчанию не показываем
  expect(screen.getByText(/Только услуга: «Приём · Пломба»/)).toBeInTheDocument()
  expect(screen.getByRole('checkbox', { name: 'Показывать имя пациента' })).not.toBeChecked()
  expect(calls).toEqual(['rotate'])
  // Ссылка — только в памяти страницы
  expect(JSON.stringify({ ...localStorage })).not.toContain('calendar')
})

test('включённый календарь: ссылки уже не видно — «Сменить ссылку» выдаёт новую, «Выключить» гасит', async () => {
  const calls = backend({ enabled: true, showPatientNames: false, createdAt: '2026-11-01T05:00:00Z' })
  renderApp()
  openItem('calendar')
  expect(await screen.findByText(/Ссылка показывается один раз/)).toBeInTheDocument()
  expect(screen.queryByLabelText('Ссылка календаря')).not.toBeInTheDocument()

  await userEvent.click(screen.getByRole('button', { name: '🔄 Сменить ссылку' }))
  expect(await screen.findByLabelText('Ссылка календаря')).toBeInTheDocument()

  await userEvent.click(screen.getByRole('button', { name: 'Выключить' }))
  expect(await screen.findByRole('button', { name: '📅 Включить календарь' })).toBeInTheDocument()
  expect(screen.queryByLabelText('Ссылка календаря')).not.toBeInTheDocument()
  expect(calls).toEqual(['rotate', 'off'])
})

test('имя пациента — только после предупреждения; «Не надо» ничего не меняет', async () => {
  const calls = backend({ enabled: true, showPatientNames: false, createdAt: '2026-11-01T05:00:00Z' })
  renderApp()
  openItem('calendar')
  const box = await screen.findByRole('checkbox', { name: 'Показывать имя пациента' })

  await userEvent.click(box)
  const warning = screen.getByRole('alertdialog', { name: 'Показывать имена пациентов?' })
  expect(warning).toHaveTextContent('уйдут в Google или Apple')
  await userEvent.click(within(warning).getByRole('button', { name: 'Не надо' }))
  expect(box).not.toBeChecked()
  expect(calls).toEqual([])

  await userEvent.click(box)
  await userEvent.click(screen.getByRole('button', { name: 'Показывать имена' }))
  expect(await screen.findByText(/Имя пациента и услуга/)).toBeInTheDocument()
  expect(box).toBeChecked()

  await userEvent.click(box)
  expect(await screen.findByText(/Только услуга/)).toBeInTheDocument()
  expect(calls).toEqual(['names:true', 'names:false'])
})

test('руководитель без кресла: сразу «Вся клиника» — в событии врач и услуга, имена выключены', async () => {
  const boss = { ...me, doctorId: undefined }
  const calls = backend(undefined, { enabled: false, showPatientNames: false }, boss)
  renderApp()
  openItem('calendar')
  await userEvent.click(await screen.findByRole('button', { name: '📅 Включить календарь клиники' }))

  expect(await screen.findByLabelText('Ссылка календаря')).toHaveTextContent(URL_HTTPS)
  expect(screen.getByText(/расписание всей клиники/)).toBeInTheDocument()
  expect(screen.getByText(/Врач и услуга: «Врач: Приём · Пломба»/)).toBeInTheDocument()
  expect(screen.getByRole('checkbox', { name: 'Показывать имя пациента' })).not.toBeChecked()
  // Переключателя нет: «Моих приёмов» без кресла не бывает
  expect(screen.queryByRole('group', { name: 'Чьи приёмы в календаре' })).not.toBeInTheDocument()
  expect(calls).toEqual(['clinic:rotate'])
})

test('врач с правом видеть всех выбирает «Мои приёмы / Вся клиника» — у каждой ленты своя ссылка', async () => {
  const calls = backend({ enabled: true, showPatientNames: false, createdAt: '2026-11-01T05:00:00Z' }, { enabled: false, showPatientNames: false })
  renderApp()
  openItem('calendar')
  const choice = await screen.findByRole('group', { name: 'Чьи приёмы в календаре' })
  expect(within(choice).getByRole('button', { name: 'Мои приёмы ✓' })).toHaveAttribute('aria-pressed', 'true')

  await userEvent.click(within(choice).getByRole('button', { name: 'Вся клиника' }))
  await userEvent.click(await screen.findByRole('button', { name: '📅 Включить календарь клиники' }))
  expect(await screen.findByLabelText('Ссылка календаря')).toBeInTheDocument()
  expect(within(choice).getByRole('button', { name: 'Вся клиника ✓' })).toHaveAttribute('aria-pressed', 'true')
  expect(calls).toEqual(['clinic:rotate'])
})

test('ассистенту пункта нет', async () => {
  server.use(http.get('*/api/patient/me', () => HttpResponse.json({ ...me, admin: false, doctorId: undefined, assistantOf: [1] })))
  renderApp()
  openItem('calendar')
  // Чужой пункт по старой ссылке — вместо него «Мой профиль»
  expect(await screen.findByRole('heading', { name: 'Мой профиль' })).toBeInTheDocument()
  expect(screen.queryByText('Календарь в телефоне')).not.toBeInTheDocument()
})
