import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { server } from '../test/server'
import { PlanExplanation } from './PlanExplanation'

type View = Schemas['PlanExplanationsView']

/** «✨ Объяснить пациенту» (V390 бэкенда): одна кнопка — черновик ИИ в окне, правка, «Показать пациенту» включено; без ИИ — пишут сами. */
function backend(initial: View) {
  let view = initial
  const sent: unknown[] = []
  server.use(
    http.get('*/api/patients/2/plan/explanation', () => HttpResponse.json(view)),
    http.post('*/api/patients/2/plan/explanation/draft', async ({ request }) => {
      const body = (await request.json()) as Schemas['PlanExplanationsDraftRequest']
      sent.push({ draft: body.lang })
      const draft: Schemas['PlanExplanationsDraft'] = { lang: body.lang ?? 'RU', text: body.lang === 'KY' ? 'Адегенде имплант коёбуз.' : 'Сначала поставим имплант — это опора.' }
      return HttpResponse.json(draft)
    }),
    http.put('*/api/patients/2/plan/explanation', async ({ request }) => {
      const body = (await request.json()) as Schemas['PlanExplanationsSaveRequest']
      sent.push(body)
      view = { ...view, text: body.text || undefined, lang: body.lang ?? 'RU', shown: Boolean(body.shown) }
      return HttpResponse.json(view)
    }),
  )
  return sent
}

function renderIt() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(<QueryClientProvider client={client}><PlanExplanation patientId={2} /></QueryClientProvider>)
}

test('с ИИ: одна кнопка — черновик сразу в окне, смена языка пишет заново, «Сохранить» с «показать пациенту»', async () => {
  const sent = backend({ lang: 'RU', shown: false, ai: true })
  renderIt()
  await userEvent.click(await screen.findByRole('button', { name: '✨ Объяснить пациенту' }))
  expect(await screen.findByDisplayValue('Сначала поставим имплант — это опора.')).toBeInTheDocument()
  expect(screen.getByText(/Написал ИИ по этапам плана/)).toBeInTheDocument()
  expect(screen.getByRole('checkbox', { name: /Показать пациенту в плане/ })).toBeChecked()

  await userEvent.click(screen.getByRole('button', { name: 'Кыргызча' }))
  expect(await screen.findByDisplayValue('Адегенде имплант коёбуз.')).toBeInTheDocument()
  const text = screen.getByRole('textbox', { name: 'Текст объяснения' })
  await userEvent.type(text, ' 3–4 ай.')
  await userEvent.click(screen.getByRole('button', { name: 'Сохранить' }))

  expect(await screen.findByText('Адегенде имплант коёбуз. 3–4 ай.')).toBeInTheDocument()
  expect(screen.getByText(/пациент видит в плане/)).toBeInTheDocument()
  expect(sent).toEqual([{ draft: 'RU' }, { draft: 'KY' }, { text: 'Адегенде имплант коёбуз. 3–4 ай.', lang: 'KY', shown: true, byAi: true }])
})

test('без ИИ: «Объяснение для пациента» — пустое окно, пишут сами; ИИ не зовём', async () => {
  const sent = backend({ lang: 'RU', shown: false, ai: false })
  renderIt()
  await userEvent.click(await screen.findByRole('button', { name: '✍️ Объяснение для пациента' }))
  expect(screen.queryByRole('button', { name: /Написать с ИИ/ })).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Сохранить' })).toBeDisabled()
  await userEvent.type(screen.getByRole('textbox', { name: 'Текст объяснения' }), 'Вылечим каналы, потом коронка.')
  await userEvent.click(screen.getByRole('checkbox', { name: /Показать пациенту/ }))
  await userEvent.click(screen.getByRole('button', { name: 'Сохранить' }))
  expect(await screen.findByText(/пациенту не показано/)).toBeInTheDocument()
  expect(sent).toEqual([{ text: 'Вылечим каналы, потом коронка.', lang: 'RU', shown: false, byAi: false }])
})
