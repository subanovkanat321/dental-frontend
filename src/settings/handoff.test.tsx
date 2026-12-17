import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { HANDOFF_DEFAULT, server } from '../test/server'
import { waitForSlow } from '../test/wait'
import { HandoffReasons } from './HandoffReasons'

type Change = Schemas['AiAdminControllerHandoffChange']

test('«Когда звать человека»: обязательные — отмечены и не снимаются; галочка и возраст ребёнка сохраняются', async () => {
  const puts: Change[] = []
  let state = HANDOFF_DEFAULT
  server.use(
    http.get('*/api/clinic/bot-handoff', () => HttpResponse.json(state)),
    http.put('*/api/clinic/bot-handoff', async ({ request }) => {
      const body = (await request.json()) as Change
      puts.push(body)
      state = {
        childAge: body.childAge ?? 6,
        reasons: state.reasons.map((r) => r.locked ? r : {
          ...r, on: (body.reasons ?? []).includes(r.id), label: r.id === 'CHILD' ? `ребёнок младше ${body.childAge} лет` : r.label,
        }),
      }
      return HttpResponse.json(state)
    }),
  )
  render(<QueryClientProvider client={new QueryClient()}><HandoffReasons /></QueryClientProvider>)
  const card = await screen.findByRole('region', { name: 'Когда звать человека' })
  const medical = await within(card).findByRole('checkbox', { name: /медицинский вопрос/ })
  expect(medical).toBeChecked()
  expect(medical).toBeDisabled()
  expect(card).toHaveTextContent('это не выключить')

  await userEvent.click(within(card).getByRole('checkbox', { name: /просит скидку/ }))
  await waitForSlow(() => expect(within(card).getByRole('checkbox', { name: /просит скидку/ })).toBeChecked())
  expect(puts).toEqual([{ reasons: ['DISCOUNT'], childAge: 6 }])

  await userEvent.click(within(card).getByRole('checkbox', { name: /ребёнок младше/ }))
  const age = await within(card).findByRole('spinbutton', { name: 'Возраст ребёнка, лет' })
  await userEvent.clear(age)
  await userEvent.type(age, '8{Enter}')
  await waitForSlow(() => expect(within(card).getByRole('checkbox', { name: /ребёнок младше 8 лет/ })).toBeChecked())
  expect(puts.at(-1)).toEqual({ reasons: ['DISCOUNT', 'CHILD'], childAge: 8 })
})
