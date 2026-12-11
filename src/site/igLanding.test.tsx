import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { server } from '../test/server'
import { EXAMPLE_SITE, IgLanding } from './IgLanding'

type City = Schemas['ClinicLeadsCity']
type Match = Schemas['ClinicLeadsMatch']

const CITIES: City[] = [{ name: 'Бишкек', clinics: 120 }, { name: 'Ош', clinics: 30 }]
const FOUND: Match[] = [
  { id: 11, name: 'Стоматология Тест', city: 'Ош', address: 'ул. Примерная, 1', alreadyInTish: false },
  { id: 12, name: 'Дент Пример', city: 'Ош', address: 'ул. Тестовая, 5', alreadyInTish: true },
]

function backend(searches: string[] = []) {
  server.use(
    http.get('*/web/signup/cities', () => HttpResponse.json(CITIES)),
    http.get('*/web/signup/clinics', ({ request }) => {
      const url = new URL(request.url)
      searches.push(`${url.searchParams.get('city')}|${url.searchParams.get('q')}`)
      return HttpResponse.json(url.searchParams.get('q') === 'нет такой' ? [] : FOUND)
    }),
  )
}

test('/ig: пример сайта, город → поиск в городе → своя клиника → её личная ссылка регистрации', async () => {
  const searches: string[] = []
  backend(searches)
  let claimed = ''
  server.use(http.post('*/web/signup/ig/:id', ({ params, request }) => {
    claimed = `${String(params.id)}:${request.headers.get('X-Dental-Web')}`
    return HttpResponse.json({ url: '/start?k=TestInviteToken_0011&from=instagram' } satisfies Schemas['SignupControllerIgClaim'])
  }))
  const go = vi.fn()
  const user = userEvent.setup()
  render(<IgLanding go={go} />)
  expect(screen.getByRole('link', { name: /Посмотреть пример сайта клиники/ })).toHaveAttribute('href', EXAMPLE_SITE)

  await user.click(await screen.findByRole('button', { name: 'Ош' }))
  expect(screen.getByRole('button', { name: 'Ош' })).toHaveAttribute('aria-pressed', 'true')
  // Пока поиска нет — «Регистрация клиники» уже видно, с городом и меткой Instagram
  expect(screen.getByRole('link', { name: 'Регистрация клиники' })).toHaveAttribute('href', '/start?from=instagram&new=1&city=%D0%9E%D1%88')

  await user.type(screen.getByRole('searchbox', { name: /Название или адрес в городе Ош/ }), 'ст')
  const list = await screen.findByRole('list', { name: 'Найденные клиники' })
  expect(searches).toContain('Ош|ст')
  // Только название и адрес, у подключённой — «уже в Tish»
  expect(within(list).getByRole('button', { name: /Стоматология Тест.*ул\. Примерная, 1/ })).toBeInTheDocument()
  expect(within(list).getByRole('button', { name: /Дент Пример.*уже в Tish/ })).toBeInTheDocument()

  await user.click(within(list).getByRole('button', { name: /Стоматология Тест/ }))
  await waitFor(() => expect(go).toHaveBeenCalledWith('/start?k=TestInviteToken_0011&from=instagram'))
  expect(claimed).toBe('11:1')
})

test('/ig: клиника уже в Tish — «Войти» и «Это не я — создать новую», без запроса ссылки', async () => {
  backend()
  let claims = 0
  server.use(http.post('*/web/signup/ig/:id', () => {
    claims++
    return HttpResponse.json({ url: '/start' })
  }))
  const user = userEvent.setup()
  render(<IgLanding go={vi.fn()} />)
  await user.click(await screen.findByRole('button', { name: 'Ош' }))
  await user.type(screen.getByRole('searchbox'), 'дент')
  await user.click(await screen.findByRole('button', { name: /Дент Пример/ }))
  const note = screen.getByRole('note')
  expect(note).toHaveTextContent('Ваша клиника уже в Tish')
  expect(within(note).getByRole('link', { name: 'Войти' })).toHaveAttribute('href', '/login')
  expect(within(note).getByRole('link', { name: 'Это не я — создать новую' })).toHaveAttribute('href', '/start?from=instagram&new=1&city=%D0%9E%D1%88')
  expect(claims).toBe(0)
})

test('/ig: ничего не нашли — подсказка и «Создайте сами»; «Другой город» ищет по всем городам от трёх букв', async () => {
  const searches: string[] = []
  backend(searches)
  const user = userEvent.setup()
  render(<IgLanding go={vi.fn()} />)
  await user.click(await screen.findByRole('button', { name: 'Бишкек' }))
  await user.type(screen.getByRole('searchbox'), 'нет такой')
  expect(await screen.findByText(/Не нашли «нет такой»/)).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Регистрация клиники' })).toHaveAttribute('href', expect.stringContaining('city=%D0%91%D0%B8%D1%88%D0%BA%D0%B5%D0%BA'))

  await user.click(screen.getByRole('button', { name: 'Другой город' }))
  await user.type(screen.getByRole('searchbox', { name: 'Название или адрес' }), 'ст')
  expect(screen.getByText(/Введите 3 буквы/)).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Регистрация клиники' })).toHaveAttribute('href', '/start?from=instagram&new=1')
  await user.type(screen.getByRole('searchbox'), 'о')
  await screen.findByRole('list', { name: 'Найденные клиники' })
  expect(searches).toContain('null|сто')
})

test('/ig: клинику подключили, пока выбирали (409 lead-in-tish) — показываем «уже в Tish»', async () => {
  backend()
  server.use(http.post('*/web/signup/ig/:id', () => HttpResponse.json(
    { status: 409, code: 'lead-in-tish', detail: 'Эта клиника уже в Tish — попросите доступ у руководителя клиники' }, { status: 409 })))
  const go = vi.fn()
  const user = userEvent.setup()
  render(<IgLanding go={go} />)
  await user.click(await screen.findByRole('button', { name: 'Ош' }))
  await user.type(screen.getByRole('searchbox'), 'ст')
  await user.click(await screen.findByRole('button', { name: /Стоматология Тест/ }))
  expect(await screen.findByRole('note')).toHaveTextContent('Ваша клиника уже в Tish')
  expect(go).not.toHaveBeenCalled()
})
