import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import { server } from '../test/server'
import { RequestPage } from './RequestPage'
import { keepLinks } from './requestLink'
import type { RequestView } from './requestText'

/** Заявка на приём по ссылке /z: сторона клиники и сторона пациента. Клиника и пациент вымышленные. */
const TOKEN = 'z'.repeat(43)
const VIEW: RequestView = {
  side: 'CLINIC', status: 'NEW', clinicName: 'Тест-Берег', address: 'ул. Вымышленная, 5', city: 'Бишкек', name: 'Айгуль', what: 'PAIN', wishDay: '2026-11-12',
  wishTime: '15:00', wishPart: 'ANY', seen: true, coming: false, telegram: false, told: false, createdAt: '2026-11-11T05:00:00Z',
}
/** 12 ноября, 15:00 по Бишкеку */
const VISIT = '2026-11-12T09:00:00Z'

function open(view: Partial<RequestView>, answers: Partial<RequestView> = {}) {
  let now = { ...VIEW, ...view }
  const sent: { action: string; body: unknown }[] = []
  const page = () => HttpResponse.json({ request: now, botUrl: now.side === 'PATIENT' ? 'https://t.me/test_bot?start=z_x' : undefined })
  server.use(
    http.get(`*/web/z/${TOKEN}`, page),
    http.put(`*/web/z/${TOKEN}/:action`, async ({ params, request }) => {
      sent.push({ action: String(params.action), body: await request.json() })
      now = { ...now, ...answers }
      return page()
    }),
  )
  window.location.hash = TOKEN
  render(<RequestPage />)
  return { sent, user: userEvent.setup() }
}

afterEach(() => {
  window.history.replaceState(null, '', '/')
  sessionStorage.clear()
  localStorage.clear()
})

test('клиника: час назвал пациент — подтвердить одним нажатием; без Telegram — ответ для чата', async () => {
  const { sent, user } = open({}, { status: 'CONFIRMED', visitAt: VISIT })
  await user.click(await screen.findByRole('button', { name: 'Подтвердить: завтра, 12 ноября, в 15:00' }))
  expect(sent).toEqual([{ action: 'time', body: { date: '2026-11-12', time: '15:00' } }])
  expect(await screen.findByText('Вы подтвердили приём')).toBeInTheDocument()
  expect(screen.getByText('Здравствуйте! Вы записаны: завтра, 12 ноября, в 15:00. Тест-Берег, Бишкек, ул. Вымышленная, 5')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Скопировать ответ' })).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Подключить Tish бесплатно' })).toHaveAttribute('href', expect.stringMatching(/^\/start/))
})

test('клиника: дня нет — выбирает сама; ответ дошёл в Telegram — копировать нечего', async () => {
  const { sent, user } = open({ wishDay: undefined, wishTime: undefined, wishPart: 'EVENING' }, { status: 'CONFIRMED', visitAt: '2026-11-11T12:00:00Z', told: true })
  expect(await screen.findByText('любой день, вечером')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Подтвердить время' })).toBeDisabled()
  await user.click(screen.getByRole('button', { name: 'Сегодня' }))
  await user.type(screen.getByLabelText('Время'), '1800')
  await user.click(screen.getByRole('button', { name: 'Подтвердить время' }))
  expect(sent).toEqual([{ action: 'time', body: { date: '2026-11-11', time: '18:00' } }])
  expect(await screen.findByText('Пациент получил ответ в Telegram.')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Скопировать ответ' })).toBeNull()
})

test('клиника не сможет; пациент отменил — действий нет', async () => {
  const { sent, user } = open({}, { status: 'DECLINED' })
  await user.click(await screen.findByRole('button', { name: 'Не сможем принять' }))
  expect(sent[0]!.action).toBe('decline')
  expect(await screen.findByText('Вы ответили, что не сможете принять')).toBeInTheDocument()
})

test('заявку отменили — клиника это видит', async () => {
  open({ status: 'CANCELLED' })
  expect(await screen.findByText('Пациент отменил заявку')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /Подтвердить|Не сможем/ })).toBeNull()
})

test('пациент ждёт: сообщение клинике со ссылкой, Telegram, отмена — в два нажатия', async () => {
  keepLinks(TOKEN, 'c'.repeat(43))
  const { sent, user } = open({ side: 'PATIENT', seen: false, phone: '996555001001', whatsapp: '996555001001' }, { status: 'CANCELLED' })
  expect(await screen.findByText('Ждём ответа клиники')).toBeInTheDocument()
  const wa = decodeURIComponent(screen.getByRole('link', { name: 'Отправить в WhatsApp' }).getAttribute('href')!)
  expect(wa).toContain(`/z#${'c'.repeat(43)}`)
  expect(screen.getByRole('link', { name: 'Подключить Telegram' })).toHaveAttribute('href', 'https://t.me/test_bot?start=z_x')
  await user.click(screen.getByRole('button', { name: 'Отменить' }))
  expect(sent).toEqual([])
  await user.click(screen.getByRole('button', { name: 'Да, отменить' }))
  expect(sent).toEqual([{ action: 'coming', body: { coming: false } }])
  expect(await screen.findByText('Вы отменили заявку')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Все стоматологии' })).toHaveAttribute('href', '/clinics')
})

test('пациенту ответили: время, «Приду», напоминание в Telegram', async () => {
  const { sent, user } = open({ side: 'PATIENT', status: 'CONFIRMED', visitAt: VISIT, telegram: true }, { coming: true })
  expect(await screen.findByText('Клиника ждёт вас')).toBeInTheDocument()
  expect(screen.getByText('завтра, 12 ноября, в 15:00')).toBeInTheDocument()
  expect(screen.queryByRole('link', { name: 'Подключить Telegram' })).toBeNull()
  await user.click(screen.getByRole('button', { name: 'Приду' }))
  expect(sent).toEqual([{ action: 'coming', body: { coming: true } }])
  expect(await screen.findByText(/Клиника знает, что вы придёте/)).toBeInTheDocument()
})

test('заявки нет — понятный текст вместо пустого экрана', async () => {
  server.use(http.get(`*/web/z/${TOKEN}`, () => HttpResponse.json({}, { status: 404 })))
  window.location.hash = TOKEN
  render(<RequestPage />)
  expect(await screen.findByRole('alert')).toHaveTextContent('Заявка не найдена или уже удалена')
})
