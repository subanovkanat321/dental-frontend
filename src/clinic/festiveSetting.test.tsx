import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { me, renderApp } from '../test/fixtures'
import { fixNow } from '../test/now'
import { server } from '../test/server'
import { waitForSlow } from '../test/wait'
import { FestiveSetting } from './FestiveSetting'

const clinic = { code: 'test1', festiveOff: false } as Schemas['ClinicView']

function renderSetting(canEdit: boolean, c = clinic) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  client.setQueryData(['clinic'], c)
  render(<QueryClientProvider client={client}><FestiveSetting canEdit={canEdit} clinic={c} /></QueryClientProvider>)
  return client
}

test('руководитель выключает новогоднее оформление для всей клиники', async () => {
  let body: Schemas['FestiveSettingsControllerFestiveView'] | null = null
  server.use(http.put('*/api/clinic/festive', async ({ request }) => {
    body = await request.json() as Schemas['FestiveSettingsControllerFestiveView']
    return HttpResponse.json(body satisfies Schemas['FestiveSettingsControllerFestiveView'])
  }))
  const client = renderSetting(true)
  const box = screen.getByRole('checkbox', { name: 'Гирлянда и снежинки с 20 декабря по 10 января' })
  expect(box).toBeChecked()
  await userEvent.click(box)
  await waitForSlow(() => expect(body).toEqual({ off: true }))
  await waitForSlow(() => expect(client.getQueryData<Schemas['ClinicView']>(['clinic'])?.festiveOff).toBe(true))
})

test('не руководитель — видит, но не меняет', () => {
  renderSetting(false, { ...clinic, festiveOff: true })
  const box = screen.getByRole('checkbox', { name: 'Гирлянда и снежинки с 20 декабря по 10 января' })
  expect(box).not.toBeChecked()
  expect(box).toBeDisabled()
  expect(screen.getByText(/Меняет руководитель/)).toBeInTheDocument()
})

describe('CRM в праздники', () => {
  afterEach(() => {
    window.location.hash = ''
    localStorage.clear()
  })

  test('гирлянда в оболочке; «Я → Оформление» — скрыть у себя, сразу и запоминается', async () => {
    fixNow('2026-12-25T10:00:00+06:00')
    server.use(http.get('*/api/patient/me', () => HttpResponse.json(me)))
    window.location.hash = '/me/appearance'
    renderApp()
    const section = await screen.findByRole('region', { name: 'Новогоднее оформление' })
    expect(document.querySelector('.festive-garland')).not.toBeNull()
    const box = within(section).getByRole('checkbox', { name: 'Гирлянда и снежинки с 20 декабря по 10 января' })
    expect(box).toBeChecked()
    await userEvent.click(box)
    expect(document.querySelector('.festive')).toBeNull()
    expect(localStorage.getItem('dental.festiveHidden')).toBe('1')
  })

  test('клиника выключила — гирлянды нет', async () => {
    fixNow('2026-12-25T10:00:00+06:00')
    server.use(http.get('*/api/patient/me', () => HttpResponse.json({ ...me, clinic: { ...me.clinic!, festiveOff: true } })))
    window.location.hash = '/me/appearance'
    renderApp()
    await screen.findByRole('region', { name: 'Новогоднее оформление' })
    expect(document.querySelector('.festive')).toBeNull()
  })
})
