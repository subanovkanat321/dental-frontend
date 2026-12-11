import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { me, renderApp } from '../test/fixtures'
import { server } from '../test/server'

type Settings = Schemas['VisitChecklistsSettings']

const SETTINGS: Settings = {
  auto: [
    { code: 'ANAMNESIS', title: 'Анамнез и аллергии проверены', on: true },
    { code: 'CONSENT', title: 'Согласие подписано', on: true },
    { code: 'PHOTO', title: 'Снимок сделан', on: true },
    { code: 'NEXT_VISIT', title: 'Следующий визит назначен', on: true },
  ],
  manual: ['Рекомендации выданы'],
  enabled: false,
}

test('«Настройки → Приём → Чек-лист приёма»: руководитель выключает пункт по данным и добавляет свой', async () => {
  let saved: Schemas['VisitChecklistControllerUpdate'] | null = null
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/clinic/visit-checklist', () => HttpResponse.json(SETTINGS)),
    http.put('*/api/clinic/visit-checklist', async ({ request }) => {
      saved = (await request.json()) as Schemas['VisitChecklistControllerUpdate']
      return HttpResponse.json({ auto: SETTINGS.auto.map((a) => ({ ...a, on: saved!.auto!.includes(a.code) })), manual: saved.manual ?? [], enabled: Boolean(saved.enabled) } satisfies Settings)
    }),
  )
  window.location.hash = '/settings/visits/visit-checklist'
  renderApp()
  // Чек-лист выключен, пока клиника не включит (V410)
  const show = await screen.findByRole('checkbox', { name: /Показывать в карточке приёма/ })
  expect(show).not.toBeChecked()
  await userEvent.click(show)
  await userEvent.click(screen.getByRole('checkbox', { name: /Снимок сделан/ }))
  await userEvent.type(screen.getByRole('textbox', { name: 'Новый пункт' }), 'Гигиена объяснена')
  await userEvent.click(screen.getByRole('button', { name: '＋ Добавить' }))
  await userEvent.click(screen.getByRole('button', { name: 'Выше: Гигиена объяснена' }))
  await userEvent.click(screen.getByRole('button', { name: 'Сохранить' }))
  expect(await screen.findByText('✓ Сохранено')).toBeInTheDocument()
  await waitFor(() => expect(saved).toEqual({ auto: ['ANAMNESIS', 'CONSENT', 'NEXT_VISIT'], manual: ['Гигиена объяснена', 'Рекомендации выданы'], enabled: true }))
})
