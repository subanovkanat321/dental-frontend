import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import { appointment, me, renderApp } from '../test/fixtures'
import { server } from '../test/server'
import DemoTeeth from './DemoTeeth'

/** Все запросы теста: пример зубов не должен ходить к API (запрос без обработчика MSW и так падает — setup.ts). */
function trackRequests(): string[] {
  const urls: string[] = []
  const on = ({ request }: { request: Request }) => { urls.push(new URL(request.url).pathname) }
  server.events.on('request:start', on)
  afterTest.push(() => server.events.removeListener('request:start', on))
  return urls
}
const afterTest: (() => void)[] = []
afterEach(() => {
  while (afterTest.length) afterTest.pop()!()
})

test('«Зубы и план — пример»: вымышленные зубы и план из 3 этапов, подсветка зубов, состояние на ходу, «Сбросить»; без запросов', async () => {
  const urls = trackRequests()
  const onClose = vi.fn()
  render(<DemoTeeth onClose={onClose} />)
  const dialog = screen.getByRole('dialog', { name: 'Зубы и план — пример' })
  expect(within(dialog).getByText('Пример — не реальный пациент')).toBeInTheDocument()

  // Та же «Дуга», что в медкарте: состояния зубов и номер этапа плана на зубе
  const tooth = (n: number) => dialog.querySelector(`.arch-tooth[data-tooth="${n}"]`)!
  expect(tooth(36)).toHaveAttribute('data-state', 'CARIES')
  expect(tooth(26)).toHaveAttribute('data-state', 'FILLING')
  expect(tooth(16)).toHaveAttribute('data-state', 'CROWN')
  expect(tooth(14)).toHaveAttribute('data-state', 'IMPLANT')
  expect(tooth(46)).toHaveAttribute('data-state', 'MISSING')
  expect(tooth(26).querySelector('[data-endo="CANALS_FILLED"]')).not.toBeNull()
  expect(screen.getByRole('button', { name: 'Зуб 46 · Нет зуба · в плане: этап 3' })).toBeInTheDocument()

  // План: этапы с ценами в сомах и итог
  const plan = screen.getByRole('region', { name: 'План лечения' })
  expect(within(plan).getByRole('heading', { name: /Этап 1 · Лечение кариеса/ })).toBeInTheDocument()
  expect(within(plan).getByRole('heading', { name: /Этап 2 · Коронка/ })).toBeInTheDocument()
  expect(within(plan).getByRole('heading', { name: /Этап 3 · Имплант/ })).toBeInTheDocument()
  expect(within(plan).getByText('18 000 сом')).toBeInTheDocument()
  expect(within(plan).getByText('Всего:').parentElement).toHaveTextContent('92 000 сом')

  // Нажали зуб — подсвечен он и его строки плана; выбранному ставим «Пломба» — без сохранения
  await userEvent.click(screen.getByRole('button', { name: /^Зуб 36 · Кариес/ }))
  expect(tooth(36)).toHaveClass('picked')
  expect(within(plan).getByRole('button', { name: /Зуб 36.*Лечение кариеса/ })).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getByText('36', { selector: 'b' })).toBeInTheDocument()
  await userEvent.click(within(screen.getByRole('group', { name: 'Показать как' })).getByRole('button', { name: /Пломба/ }))
  expect(tooth(36)).toHaveAttribute('data-state', 'FILLING')
  // Строка плана тоже выбирает зуб
  await userEvent.click(within(plan).getByRole('button', { name: /Зуб 26.*Коронка/ }))
  expect(tooth(26)).toHaveClass('picked')

  // «Сбросить» — пример как был, выбор снят
  await userEvent.click(screen.getByRole('button', { name: /Сбросить/ }))
  expect(tooth(36)).toHaveAttribute('data-state', 'CARIES')
  expect(dialog.querySelectorAll('.arch-tooth.picked')).toHaveLength(0)

  // Ребёнок — молочные зубы и свой план
  await userEvent.click(screen.getByRole('button', { name: 'Ребёнок' }))
  expect(tooth(54)).toHaveAttribute('data-state', 'CARIES')
  expect(tooth(36)).toBeNull()
  expect(within(plan).getByText(/пульпотомия/)).toBeInTheDocument()

  // KG — подписи для пациента
  await userEvent.click(screen.getByRole('button', { name: 'KG' }))
  expect(screen.getByRole('dialog', { name: 'Тиштер жана план — үлгү' })).toBeInTheDocument()
  expect(screen.getByText('Үлгү — чыныгы пациент эмес')).toBeInTheDocument()

  // Esc: снять выбор, потом закрыть
  await userEvent.click(tooth(54))
  fireEvent.keyDown(window, { key: 'Escape' })
  expect(onClose).not.toHaveBeenCalled()
  expect(dialog.querySelectorAll('.arch-tooth.picked')).toHaveLength(0)
  fireEvent.keyDown(window, { key: 'Escape' })
  expect(onClose).toHaveBeenCalled()

  expect(urls).toEqual([])
})

test('раздел «Для пациента»: «Зубы и план — пример» открывается без запросов о пациентах и закрывается', async () => {
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/appointments', () => HttpResponse.json([appointment(34, 1, '12:00', 'Тест')])),
  )
  renderApp()
  const nav = await screen.findByRole('navigation', { name: 'Разделы' })
  await userEvent.click(within(nav).getByRole('button', { name: 'Для пациента' }))
  const urls = trackRequests()
  await userEvent.click(await screen.findByRole('button', { name: /Зубы и план — пример/ }))
  const dialog = await screen.findByRole('dialog', { name: 'Зубы и план — пример' })
  expect(dialog.querySelectorAll('.arch-tooth').length).toBeGreaterThan(20)
  await userEvent.click(dialog.querySelector('.arch-tooth[data-tooth="47"]')!)
  await userEvent.click(within(dialog).getByRole('button', { name: 'Закрыть' }))
  expect(screen.queryByRole('dialog', { name: 'Зубы и план — пример' })).toBeNull()
  expect(urls.filter((u) => u.startsWith('/api/patients'))).toEqual([])
})
