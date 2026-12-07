import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { afterEach, expect, test, vi } from 'vitest'

import type { Schemas } from '../api/client'
import { missedCallText, selfBookingUrl, whatsappFollowUpText } from '../lib/texts'
import { me, renderApp } from '../test/fixtures'
import { server } from '../test/server'
import { WHATSAPP_HANDOFF, WHATSAPP_MISSED } from './leadsApi'

type Lead = Schemas['LeadView']

/**
 * «📞 Пропущенный в WhatsApp» во «Пациенты → Перезвонить» (2026-12-07): номер → обращение «Перезвонить: сейчас», в строке
 * «Написать» с готовым текстом. Люди и номера вымышленные (+996 700 000 0xx).
 */

const profile: Schemas['BookingViewsMe'] = { ...me, clinic: { ...me.clinic!, code: 'test-clinic' } }

function lead(id: number, extra: Partial<Lead>): Lead {
  const now = new Date().toISOString()
  return {
    id, phone: `9967000000${String(id).padStart(2, '0')}`, channel: 'WHATSAPP', status: 'NEW', due: true, overdue: false, responsibleId: 111,
    responsibleName: 'Айгерим', createdByName: 'Айгерим', createdAt: now, updatedAt: now, callbackAt: now, statusTitle: 'Новое', mine: true,
    wish: WHATSAPP_MISSED, ...extra,
  }
}

function backend(leads: Lead[] = [], created: Lead = lead(9, { phone: '996700000091', patientId: 7, patientName: 'Нурлан Тестов' })) {
  const sent: unknown[] = []
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(profile)),
    http.get('*/api/leads', () => HttpResponse.json(leads)),
    http.post('*/api/leads/missed-whatsapp', async ({ request }) => {
      sent.push(await request.json())
      leads = [...leads, created]
      return HttpResponse.json(created)
    }),
  )
  return sent
}

afterEach(() => { vi.restoreAllMocks() })

test('текст «Написать»: клиника и ссылка на самозапись; без ссылки — «напишите, когда удобно»', () => {
  expect(selfBookingUrl('smile', 'https://tish.kg')).toBe('https://tish.kg/c/smile#book')
  expect(selfBookingUrl(null)).toBeNull()
  expect(missedCallText('Смайл', 'https://tish.kg/c/smile#book')).toBe(
    'Здравствуйте! Вы звонили в «Смайл», мы не успели ответить. Удобно записаться здесь: https://tish.kg/c/smile#book или напишите, когда удобно.')
  expect(missedCallText('Стоматология «Тест»', null)).toBe(
    'Здравствуйте! Вы звонили в Стоматология «Тест», мы не успели ответить. Напишите, когда вам удобно.')
  expect(whatsappFollowUpText('Смайл')).toBe('Здравствуйте! Это администратор «Смайл». Вы писали нам в WhatsApp — чем помочь?')
})

test('кнопка → вставили номер с +996 → обращение «сейчас», пациент найден, «Написать» открывает WhatsApp с текстом', async () => {
  const sent = backend()
  const opened: string[] = []
  vi.spyOn(window, 'open').mockImplementation((url) => { opened.push(String(url)); return null })
  window.location.hash = '/patients/calls'
  renderApp()
  const region = await screen.findByRole('region', { name: 'Перезвонить' })
  await userEvent.click(within(region).getByRole('button', { name: '📞 Пропущенный в WhatsApp' }))
  const form = within(region).getByRole('form', { name: 'Пропущенный в WhatsApp' })
  const input = within(form).getByRole('textbox', { name: 'Номер, который звонил' })
  await userEvent.click(input)
  await userEvent.paste('+996 700 000 091')
  expect(input).toHaveValue('700 000 091')
  await userEvent.click(within(form).getByRole('button', { name: 'В «Перезвонить»' }))
  await waitFor(() => expect(sent).toEqual([{ phone: '+996700000091' }]))
  const status = await within(form).findByRole('status')
  expect(status).toHaveTextContent('Нурлан Тестов')
  expect(status).toHaveTextContent('в списке «Перезвонить»')
  // Обращение — в списке, со своей «Написать»
  const row = await within(region).findByRole('listitem', { name: 'Нурлан Тестов' })
  expect(row).toHaveTextContent(WHATSAPP_MISSED)
  await userEvent.click(within(row).getByRole('button', { name: 'Написать в WhatsApp: Нурлан Тестов' }))
  expect(opened).toHaveLength(1)
  expect(opened[0]).toContain('phone=996700000091')
  const text = decodeURIComponent(new URL(opened[0]!).searchParams.get('text') ?? '')
  expect(text).toContain('Вы звонили в Стоматология «Тест», мы не успели ответить.')
  expect(text).toContain(`${window.location.origin}/c/test-clinic#book`)
})

test('номер с 0 — нормализуется; незнакомый — «Новый»; ошибка сервера — под полем', async () => {
  const sent = backend([], lead(8, { phone: '996555123456' }))
  window.location.hash = '/patients/calls'
  renderApp()
  const region = await screen.findByRole('region', { name: 'Перезвонить' })
  await userEvent.click(within(region).getByRole('button', { name: '📞 Пропущенный в WhatsApp' }))
  const form = within(region).getByRole('form', { name: 'Пропущенный в WhatsApp' })
  await userEvent.click(within(form).getByRole('textbox', { name: 'Номер, который звонил' }))
  await userEvent.paste('0555 12-34-56')
  await userEvent.click(within(form).getByRole('button', { name: 'В «Перезвонить»' }))
  await waitFor(() => expect(sent).toEqual([{ phone: '+996555123456' }]))
  expect(await within(form).findByRole('status')).toHaveTextContent('Новый · +996 555 123 456')
  // В списке незнакомый номер помечен «новый»
  const row = await within(region).findByRole('listitem', { name: '+996 555 123 456' })
  expect(row).toHaveTextContent('новый')

  server.use(http.post('*/api/leads/missed-whatsapp', () => HttpResponse.json(
    { type: 'about:blank', title: 'Unprocessable Entity', status: 422, detail: 'Номер слишком короткий', errors: [{ field: 'phone', message: 'Номер слишком короткий' }] },
    { status: 422, headers: { 'Content-Type': 'application/problem+json' } })))
  await userEvent.type(within(form).getByRole('textbox', { name: 'Номер, который звонил' }), '12')
  await userEvent.click(within(form).getByRole('button', { name: 'В «Перезвонить»' }))
  expect(await within(form).findByRole('alert')).toHaveTextContent('Номер слишком короткий')
})

test('обращение, где ИИ передал людям, — «Написать» с «чем помочь?», не про звонок', async () => {
  backend([lead(3, { wish: WHATSAPP_HANDOFF, patientId: 4, patientName: 'Айжан Вымышленная' })])
  const opened: string[] = []
  vi.spyOn(window, 'open').mockImplementation((url) => { opened.push(String(url)); return null })
  window.location.hash = '/patients/calls'
  renderApp()
  const row = await within(await screen.findByRole('region', { name: 'Перезвонить' })).findByRole('listitem', { name: 'Айжан Вымышленная' })
  await userEvent.click(within(row).getByRole('button', { name: 'Написать в WhatsApp: Айжан Вымышленная' }))
  const text = decodeURIComponent(new URL(opened[0]!).searchParams.get('text') ?? '')
  expect(text).toContain('Вы писали нам в WhatsApp')
  expect(text).not.toContain('звонили')
})
