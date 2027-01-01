import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { server } from '../test/server'
import { PayPage } from './PayPage'
import { payToken } from './payToken'

const TOKEN = 'c'.repeat(43)

afterEach(() => {
  window.history.replaceState(null, '', '/')
  localStorage.clear()
})

test('токен — только из /pay/<43 знака>', () => {
  expect(payToken(`/pay/${TOKEN}`)).toBe(TOKEN)
  expect(payToken('/pay/short')).toBeNull()
  expect(payToken(`/r/${TOKEN}`)).toBeNull()
})

test('/pay/<токен>: QR, клиника, врач и реквизиты — без пациента и суммы', async () => {
  window.history.replaceState(null, '', `/pay/${TOKEN}`)
  server.use(http.get(`*/web/pay/${TOKEN}`, () => HttpResponse.json({
    clinicName: 'Стоматология «Тест»', doctorName: 'Айгерим Садыкова', details: 'MBANK 0555 123 456 (Айгерим С.)', paid: false, reported: false,
  } satisfies Schemas['PayRequisitesPage'])))
  render(<PayPage />)
  expect(await screen.findByRole('heading', { name: 'QR для оплаты' })).toBeInTheDocument()
  expect(screen.getByRole('img', { name: 'QR для оплаты' })).toHaveAttribute('src', `/web/pay/${TOKEN}/qr`)
  expect(screen.getByText('Стоматология «Тест»')).toBeInTheDocument()
  expect(screen.getByText('Врач: Айгерим Садыкова')).toBeInTheDocument()
  expect(screen.getByText('MBANK 0555 123 456 (Айгерим С.)')).toBeInTheDocument()
  expect(document.body).not.toHaveTextContent(/сом/)
})

test('QR заменили — ссылка не открывается: попросить новый', async () => {
  window.history.replaceState(null, '', `/pay/${TOKEN}`)
  server.use(http.get(`*/web/pay/${TOKEN}`, () => HttpResponse.json({ status: 404 }, { status: 404 })))
  render(<PayPage />)
  expect(await screen.findByRole('alert')).toHaveTextContent('QR не найден или клиника его заменила')
})

test('ссылка «QR на оплату»: сумма к оплате сейчас и QR банка с ней — без пациента и услуг', async () => {
  window.history.replaceState(null, '', `/pay/${TOKEN}`)
  const qr = 'https://app.mbank.kg/qr/#000201010211520480215303417540650000063041234'
  server.use(http.get(`*/web/pay/${TOKEN}`, () => HttpResponse.json({
    clinicName: 'Стоматология «Тест»', amountSom: 5000, visitDate: '2026-12-10', bankQr: qr, bankName: 'MBank', paid: false, reported: false,
  } satisfies Schemas['PayRequisitesPage'])))
  render(<PayPage />)
  expect(await screen.findByRole('heading', { name: /К оплате: 5\s000 сом/ })).toBeInTheDocument()
  expect(screen.getByText('за приём 10.12')).toBeInTheDocument()
  // Компьютер: QR крупно первым — его сканируют телефоном
  expect(await screen.findByRole('img', { name: /К оплате/ })).toHaveAttribute('data-link', qr)
  expect(screen.getByText('Отсканируйте QR телефоном в приложении любого банка — сумма уже вписана.')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: /Я оплатил\(а\)/ })).toBeInTheDocument()
})

test('ссылка «QR на оплату» после оплаты — «Оплачено», QR нет', async () => {
  window.history.replaceState(null, '', `/pay/${TOKEN}`)
  server.use(http.get(`*/web/pay/${TOKEN}`, () => HttpResponse.json({
    clinicName: 'Стоматология «Тест»', amountSom: 0, visitDate: '2026-12-10', paid: true, reported: false,
  } satisfies Schemas['PayRequisitesPage'])))
  render(<PayPage />)
  expect(await screen.findByRole('heading', { name: '✅ Оплачено — спасибо!' })).toBeInTheDocument()
  expect(screen.queryByRole('img')).not.toBeInTheDocument()
})

const QR = 'https://app.mbank.kg/qr/#000201010211520480215303417540650000063041234'

/** Телефон: (pointer: coarse) — пациент открыл ссылку на том же телефоне, где банк. */
function asPhone() {
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: true, media: query, addEventListener: () => undefined, removeEventListener: () => undefined }))
}

function duePage(extra: Partial<Schemas['PayRequisitesPage']> = {}): Schemas['PayRequisitesPage'] {
  return {
    clinicName: 'Стоматология «Тест»', amountSom: 5000, visitDate: '2026-12-10', bankQr: QR, bankName: 'MBank',
    details: 'MBANK 0555 123 456 (Айгерим С.)', paid: false, reported: false, ...extra,
  }
}

describe('телефон: оплатить без сканирования своего экрана', () => {
  afterEach(() => vi.unstubAllGlobals())

  test('сумма → «Сохранить QR» (главная) → другой банк → реквизиты → QR свёрнут; кнопки банка пока нет', async () => {
    asPhone()
    window.history.replaceState(null, '', `/pay/${TOKEN}`)
    server.use(http.get(`*/web/pay/${TOKEN}`, () => HttpResponse.json(duePage())))
    render(<PayPage />)
    const save = await screen.findByRole('button', { name: /Сохранить QR в галерею/ })
    expect(save).toHaveClass('primary')
    expect(screen.queryByRole('link', { name: 'Оплатить в MBank' })).not.toBeInTheDocument()
    const other = screen.getByText('У меня другой банк')
    const show = screen.getByText('Показать QR')
    // Порядок на экране: сохранить, другой банк, QR
    expect(save.compareDocumentPosition(other) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(other.compareDocumentPosition(show) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    // QR — внутри свёрнутого «Показать QR»
    expect(show.closest('details')).not.toHaveAttribute('open')
    expect(screen.getByRole('button', { name: 'Скопировать сумму' })).toBeInTheDocument()
    expect(within(other.closest('details') as HTMLElement).getByText(/значок галереи/)).toBeInTheDocument()
  })

  test('реквизиты: номер копируется одной кнопкой, сумма — цифрами', async () => {
    asPhone()
    const writeText = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } })
    window.history.replaceState(null, '', `/pay/${TOKEN}`)
    server.use(http.get(`*/web/pay/${TOKEN}`, () => HttpResponse.json(duePage())))
    render(<PayPage />)
    await userEvent.click(await screen.findByRole('button', { name: 'Скопировать 0555 123 456' }))
    expect(writeText).toHaveBeenCalledWith('0555123456')
    await userEvent.click(screen.getByRole('button', { name: 'Скопировать сумму' }))
    expect(writeText).toHaveBeenLastCalledWith('5000')
    expect(await screen.findAllByText('Скопировано')).not.toHaveLength(0)
  })

  test('вернулся на страницу — сумма и «Оплачено» свежие; связи нет — остаётся что было', async () => {
    asPhone()
    window.history.replaceState(null, '', `/pay/${TOKEN}`)
    let answer: () => Response = () => HttpResponse.json(duePage())
    server.use(http.get(`*/web/pay/${TOKEN}`, () => answer()))
    render(<PayPage />)
    expect(await screen.findByRole('heading', { name: /5\s000 сом/ })).toBeInTheDocument()
    const back = () => act(() => { document.dispatchEvent(new Event('visibilitychange')) })
    // Врач поправил услугу, пока пациент был в приложении банка
    answer = () => HttpResponse.json(duePage({ amountSom: 8000 }))
    back()
    expect(await screen.findByRole('heading', { name: /8\s000 сом/ })).toBeInTheDocument()
    answer = () => HttpResponse.error()
    back()
    await new Promise((r) => { setTimeout(r, 50) })
    expect(screen.getByRole('heading', { name: /8\s000 сом/ })).toBeInTheDocument()
    answer = () => HttpResponse.json(duePage({ paid: true }))
    back()
    expect(await screen.findByRole('heading', { name: /Оплачено/ })).toBeInTheDocument()
  })

  test('«Я оплатил(а)» — клиника проверит; кнопки больше нет', async () => {
    asPhone()
    let reported = 0
    window.history.replaceState(null, '', `/pay/${TOKEN}`)
    server.use(
      http.get(`*/web/pay/${TOKEN}`, () => HttpResponse.json(duePage())),
      http.post(`*/web/pay/${TOKEN}/reported`, () => {
        reported++
        return HttpResponse.json(duePage({ reported: true }))
      }),
    )
    render(<PayPage />)
    await userEvent.click(await screen.findByRole('button', { name: /Я оплатил\(а\)/ }))
    expect(await screen.findByText('✅ Спасибо! Клиника проверит перевод и отметит оплату.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Я оплатил\(а\)/ })).not.toBeInTheDocument()
    expect(reported).toBe(1)
  })

  test('по-кыргызски: кнопки и шаги переведены', async () => {
    asPhone()
    window.history.replaceState(null, '', `/pay/${TOKEN}`)
    server.use(http.get(`*/web/pay/${TOKEN}`, () => HttpResponse.json(duePage())))
    render(<PayPage />)
    await userEvent.click(await screen.findByRole('button', { name: 'Кыргызча' }))
    expect(screen.queryByRole('link', { name: 'MBank аркылуу төлөө' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Мен төлөдүм/ })).toBeInTheDocument()
    expect(screen.getByText('Менин башка банкым бар')).toBeInTheDocument()
  })

  test('QR без суммы из напоминания: «Сохранить QR», кнопки банка и «Я оплатил(а)» нет', async () => {
    asPhone()
    window.history.replaceState(null, '', `/pay/${TOKEN}`)
    server.use(http.get(`*/web/pay/${TOKEN}`, () => HttpResponse.json({
      clinicName: 'Стоматология «Тест»', bankQr: QR, bankName: 'MBank', paid: false, reported: false,
    } satisfies Schemas['PayRequisitesPage'])))
    render(<PayPage />)
    expect(await screen.findByRole('button', { name: /Сохранить QR в галерею/ })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Оплатить в MBank' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Я оплатил/ })).not.toBeInTheDocument()
  })
})
