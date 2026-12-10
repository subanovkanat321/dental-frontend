import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { server } from '../test/server'
import { SignPage } from './SignPage'

/** «Подписать дома» (V384): /s#<секрет> — анкета на телефоне пациента, устаревшая ссылка. Данные вымышленные. */
const TOKEN = 'A'.repeat(43)

afterEach(() => {
  window.history.replaceState(null, '', '/')
  localStorage.clear()
})

const anamnesis: Schemas['HomeSignsPage'] = {
  kind: 'ANAMNESIS', clinic: 'Улыбка Тест', title: 'Анкета о здоровье', expiresAt: '2026-12-16T06:00:00Z', lang: 'ru',
  questions: [
    { id: 1, section: 'Общее', kind: 'CHECK_TEXT', title: 'Аллергия на лекарства' },
    { id: 2, section: 'Общее', kind: 'CHECK', title: 'Сахарный диабет' },
  ],
}

test('анкета по ссылке: ответы уходят на сервер, после — «Спасибо»; секрет только во фрагменте адреса', async () => {
  window.history.replaceState(null, '', `/s#${TOKEN}`)
  const sent: unknown[] = []
  server.use(
    http.get(`/web/sign/${TOKEN}`, () => HttpResponse.json(anamnesis)),
    http.post(`/web/sign/${TOKEN}`, async ({ request }) => { sent.push(await request.json()); return new HttpResponse(null, { status: 204 }) }),
  )
  render(<SignPage />)
  expect(await screen.findByRole('heading', { name: 'Анкета о здоровье' })).toBeInTheDocument()
  expect(screen.getByText('Улыбка Тест')).toBeInTheDocument()
  expect(screen.getByText(/действует до 16\.12\.2026/)).toBeInTheDocument()
  const allergy = screen.getAllByRole('group', { name: 'Аллергия на лекарства' }).at(-1)!
  await userEvent.click(within(allergy).getByRole('button', { name: 'Да' }))
  await userEvent.type(screen.getByRole('textbox', { name: 'Аллергия на лекарства — что именно' }), 'пенициллин')
  await userEvent.click(screen.getByRole('button', { name: 'Отправить анкету' }))
  expect(await screen.findByRole('heading', { name: 'Спасибо!' })).toBeInTheDocument()
  expect(sent).toEqual([{ answers: [{ questionId: 1, yes: true, text: 'пенициллин' }, { questionId: 2, yes: false, text: '' }] }])
})

test('договор: «Подписать» — только после галочки «прочитал»', async () => {
  window.history.replaceState(null, '', `/s#${TOKEN}`)
  server.use(http.get(`/web/sign/${TOKEN}`, () => HttpResponse.json({
    kind: 'CONTRACT', clinic: 'Улыбка Тест', title: 'Договор на оказание услуг', text: 'Текст договора для теста.', questions: [], expiresAt: '2026-12-16T06:00:00Z', lang: 'ru',
  } satisfies Schemas['HomeSignsPage'])))
  render(<SignPage />)
  expect(await screen.findByText('Текст договора для теста.')).toBeInTheDocument()
  const sign = screen.getByRole('button', { name: '✍️ Подписать' })
  expect(sign).toBeDisabled()
  await userEvent.click(screen.getByRole('checkbox', { name: /прочитал\(а\) договор/ }))
  expect(sign).toBeEnabled()
})

test('использованная или чужая ссылка — «устарела», без подробностей; кривой фрагмент — без запроса', async () => {
  window.history.replaceState(null, '', `/s#${TOKEN}`)
  server.use(http.get(`/web/sign/${TOKEN}`, () => HttpResponse.json({ detail: 'gone' }, { status: 404 })))
  const { unmount } = render(<SignPage />)
  expect(await screen.findByRole('alert')).toHaveTextContent('Ссылка устарела или уже использована')
  unmount()
  window.history.replaceState(null, '', '/s#short')
  render(<SignPage />)
  expect(screen.getByRole('alert')).toHaveTextContent('Ссылка устарела')
})

/** Язык пациента (2026-12-10): сервер сказал «ky» — подписи и кнопки по-кыргызски, текст договора — как у клиники. */
test('кыргызоязычному пациенту — страница по-кыргызски; переключатель «Русский» возвращает русский', async () => {
  window.history.replaceState(null, '', `/s#${TOKEN}`)
  server.use(http.get(`/web/sign/${TOKEN}`, () => HttpResponse.json({
    kind: 'CONTRACT', clinic: 'Улыбка Тест', title: 'Договор на оказание услуг', text: 'Текст договора для теста.', questions: [],
    expiresAt: '2026-12-16T06:00:00Z', lang: 'ky',
  } satisfies Schemas['HomeSignsPage'])))
  render(<SignPage />)
  expect(await screen.findByText('Текст договора для теста.')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Кыргызча' })).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getByText(/бир жолу гана иштейт, 16\.12\.2026 чейин/)).toBeInTheDocument()
  const sign = screen.getByRole('button', { name: '✍️ Кол коюу' })
  expect(sign).toBeDisabled()
  await userEvent.click(screen.getByRole('checkbox', { name: 'Келишимди окудум жана макулмун' }))
  await userEvent.click(sign)
  const pad = screen.getByRole('dialog', { name: 'Кол тамга' })
  expect(within(pad).getByRole('button', { name: 'Өчүрүү' })).toBeInTheDocument()
  await userEvent.click(within(pad).getByRole('button', { name: 'Жокко чыгаруу' }))

  await userEvent.click(screen.getByRole('button', { name: 'Русский' }))
  expect(screen.getByRole('button', { name: '✍️ Подписать' })).toBeInTheDocument()
  expect(screen.getByText(/действует до 16\.12\.2026/)).toBeInTheDocument()
  expect(window.location.hash).toBe(`#${TOKEN}`)
})

test('анкета кыргызоязычному: свой заголовок и «Ооба / Жок», вопросы — как у клиники', async () => {
  window.history.replaceState(null, '', `/s#${TOKEN}`)
  server.use(http.get(`/web/sign/${TOKEN}`, () => HttpResponse.json({ ...anamnesis, title: 'Анкета пациента', lang: 'ky' })))
  render(<SignPage />)
  expect(await screen.findByRole('heading', { name: 'Бейтаптын анкетасы' })).toBeInTheDocument()
  const allergy = screen.getAllByRole('group', { name: 'Аллергия на лекарства' }).at(-1)!
  await userEvent.click(within(allergy).getByRole('button', { name: 'Ооба' }))
  expect(screen.getByRole('textbox', { name: 'Аллергия на лекарства — эмне экенин жазыңыз' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Анкетаны жөнөтүү' })).toBeInTheDocument()
})

test('устаревшая ссылка по-кыргызски, если пациент выбрал «Кыргызча» (?lang=ky)', async () => {
  window.history.replaceState(null, '', `/s?lang=ky#${TOKEN}`)
  server.use(http.get(`/web/sign/${TOKEN}`, () => HttpResponse.json({ detail: 'gone' }, { status: 404 })))
  render(<SignPage />)
  expect(await screen.findByRole('alert')).toHaveTextContent('Шилтеменин мөөнөтү бүттү')
})
