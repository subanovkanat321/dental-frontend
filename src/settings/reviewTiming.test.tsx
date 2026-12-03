import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { me, openItem, renderApp } from '../test/fixtures'
import { server } from '../test/server'
import { waitForSlow } from '../test/wait'

type View = Schemas['ReviewSettingsControllerReviewTimingView']
type Change = Schemas['ReviewSettingsControllerReviewChangeView']

function backend(timing: View['timing'] = 'TWO_HOURS') {
  const puts: View[] = []
  let state: View = { timing }
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/clinic/review-timing', () => HttpResponse.json(state)),
    http.put('*/api/clinic/review-timing', async ({ request }) => {
      const body = (await request.json()) as View
      puts.push(body)
      state = body
      return HttpResponse.json(state)
    }),
  )
  return puts
}

afterEach(() => { window.location.hash = '' })

test('«Оценка приёма»: по умолчанию — через 2 часа; выбор сохраняется сразу', async () => {
  const puts = backend()
  renderApp()
  openItem('reviews')
  const box = await screen.findByRole('region', { name: 'Когда спрашивать оценку' })
  expect(box).toHaveTextContent('С 21:00 до 9:00 бот не пишет')
  const twoHours = within(box).getByRole('radio', { name: /Через 2 часа после приёма/ })
  await waitForSlow(() => expect(twoHours).toBeChecked())

  await userEvent.click(within(box).getByRole('radio', { name: /На следующий день в 12:00/ }))
  await waitForSlow(() => expect(within(box).getByRole('radio', { name: /На следующий день/ })).toBeChecked())
  expect(puts).toEqual([{ timing: 'NEXT_DAY' }])
  expect(twoHours).not.toBeChecked()
})

test('«Пациент может изменить оценку»: по умолчанию «Нельзя»; 7 дней сохраняется сразу; ошибка сервера — под полем', async () => {
  backend()
  const puts: Change[] = []
  let state: Change = { days: 0 }
  server.use(
    http.get('*/api/clinic/review-change', () => HttpResponse.json(state)),
    http.put('*/api/clinic/review-change', async ({ request }) => {
      const body = (await request.json()) as Change
      puts.push(body)
      if (body.days === 30) {
        return HttpResponse.json({ status: 403, detail: 'Можно ли пациенту изменить оценку, решает руководитель клиники' }, { status: 403 })
      }
      state = body
      return HttpResponse.json(state)
    }),
  )
  renderApp()
  openItem('reviews')
  const box = await screen.findByRole('region', { name: 'Пациент может изменить оценку' })
  await waitForSlow(() => expect(within(box).getByRole('radio', { name: /Нельзя/ })).toBeChecked())

  await userEvent.click(within(box).getByRole('radio', { name: /В течение 7 дней/ }))
  await waitForSlow(() => expect(within(box).getByRole('radio', { name: /В течение 7 дней/ })).toBeChecked())
  expect(puts).toEqual([{ days: 7 }])

  await userEvent.click(within(box).getByRole('radio', { name: /В течение 30 дней/ }))
  expect(await within(box).findByRole('alert')).toHaveTextContent('решает руководитель')
  await waitForSlow(() => expect(within(box).getByRole('radio', { name: /В течение 7 дней/ })).toBeChecked())
})
