import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { readDeepLink } from '../lib/deepLink'
import { kindText, markText, statusText, templateStatusText } from '../lib/whatsapp'
import { me, openItem, renderApp } from '../test/fixtures'
import { server } from '../test/server'
import { waitForSlow } from '../test/wait'
import { clinicMode } from '../test/whatsapp'

type View = Schemas['WhatsAppAdminClinicView']

const connected: View = {
  available: true, connected: true, displayPhone: '+996 555 900 900', confirmation: true, reminder: true, soon: true,
  aiAnswers: false, aiReady: true, embedded: false, coexistence: false, voiceText: false, voiceAvailable: false, tokenInvalid: false, ...clinicMode(true),
  templates: [
    { name: 'appointment_confirmation', kind: 'CONFIRMATION', lang: 'ru', status: 'APPROVED' },
    { name: 'appointment_reminder', kind: 'REMINDER', lang: 'ru', status: 'APPROVED' },
    { name: 'appointment_reminder', kind: 'REMINDER', lang: 'ky_KG', status: 'REJECTED', reason: 'INVALID_FORMAT' },
    { name: 'appointment_soon', kind: 'SOON', lang: 'ru', status: 'PENDING' },
  ],
  recent: [
    { id: 3, createdAt: '2026-11-24T12:00:00Z', kind: 'REMINDER', status: 'READ', appointmentId: 10 },
    { id: 2, createdAt: '2026-11-24T11:00:00Z', kind: 'CONFIRMATION', status: 'FAILED', errorCode: 131026, appointmentId: 11 },
  ],
}

const notConnected: View = {
  available: false, connected: false, confirmation: true, reminder: true, soon: true, templates: [], recent: [],
  aiAnswers: false, aiReady: false, embedded: false, coexistence: false, voiceText: false, voiceAvailable: false, tokenInvalid: false,
  ...clinicMode(false),
}

function backend(view: View) {
  const puts: unknown[] = []
  let submits = 0
  let state = view
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/clinic/whatsapp', () => HttpResponse.json(state)),
    http.put('*/api/clinic/whatsapp', async ({ request }) => {
      const body = (await request.json()) as Schemas['WhatsAppControllerKinds']
      puts.push(body)
      state = { ...state, confirmation: body.confirmation ?? true, reminder: body.reminder ?? true, soon: body.soon ?? true,
        auto: (body.auto ?? state.auto) as View['auto'] }
      return HttpResponse.json(state)
    }),
    http.post('*/api/clinic/whatsapp/templates', () => {
      submits++
      return HttpResponse.json(state)
    }),
  )
  return { puts, submits: () => submits }
}

afterEach(() => { window.location.hash = '' })

test('«Отправлять само»: этап 3 — галочки видов, рекламные помечены, сохраняется список auto', async () => {
  const { puts } = backend({ ...connected, auto: ['DEBT'] })
  renderApp()
  openItem('whatsapp')
  const box = await screen.findByRole('region', { name: 'Отправлять само' })
  expect(within(box).getByRole('checkbox', { name: /Напоминание о долге/ })).toBeChecked()
  const groups = within(box).getByRole('checkbox', { name: /Сообщения группам/ })
  expect(groups).not.toBeChecked()
  expect(groups.closest('label')).toHaveTextContent('реклама')
  expect(box).toHaveTextContent('«Стоп»')
  await userEvent.click(groups)
  // Рекламные платные — включить только после вопроса с ценой одного сообщения
  const dialog = await screen.findByRole('alertdialog')
  expect(dialog).toHaveTextContent('≈ 5 сом за сообщение')
  expect(puts).toEqual([])
  await userEvent.click(within(dialog).getByRole('button', { name: 'Включить' }))
  await waitForSlow(() => expect(puts).toEqual([{ confirmation: true, reminder: true, soon: true, auto: ['DEBT', 'GROUP'] }]))
  await waitForSlow(() => expect(within(box).getByRole('checkbox', { name: /Сообщения группам/ })).toBeChecked())
  expect(statusText('HELD')).toBe('ждёт «Показать»')
  expect(kindText('DOCUMENTS')).toBe('Документы после приёма')
})

test('«Настройки → Сообщения пациентам → WhatsApp» не подключён: что это и «Подключение — через владельца Tish»', async () => {
  backend(notConnected)
  renderApp()
  openItem('whatsapp')
  const box = await screen.findByRole('region', { name: 'Не подключён' })
  expect(box).toHaveTextContent('Подключение — через владельца Tish')
  expect(box).toHaveTextContent('«Приду / Перенести / Отменить»')
  expect(screen.queryByRole('region', { name: 'Что отправлять' })).not.toBeInTheDocument()
})

test('«Настройки → Сообщения пациентам → WhatsApp» подключён: номер, галочки, статусы шаблонов, последние сообщения без имён и номеров', async () => {
  const { puts, submits } = backend(connected)
  renderApp()
  openItem('whatsapp')
  expect(await screen.findByRole('region', { name: 'Подключение' })).toHaveTextContent('+996 555 900 900')

  const kinds = screen.getByRole('region', { name: 'Что отправлять' })
  const soon = within(kinds).getByRole('checkbox', { name: /За 2 часа/ })
  expect(soon).toBeChecked()
  await userEvent.click(soon)
  await waitForSlow(() => expect(puts).toEqual([{ confirmation: true, reminder: true, soon: false }]))
  await waitForSlow(() => expect(within(kinds).getByRole('checkbox', { name: /За 2 часа/ })).not.toBeChecked())

  const templates = screen.getByRole('region', { name: 'Шаблоны' })
  const reminderRow = within(templates).getByRole('row', { name: /Напоминание накануне/ })
  expect(reminderRow).toHaveTextContent('утверждён')
  expect(reminderRow).toHaveTextContent('отклонён')
  expect(within(templates).getByRole('row', { name: /За 2 часа/ })).toHaveTextContent('на проверке')
  await userEvent.click(within(templates).getByRole('button', { name: 'Отправить шаблоны на проверку' }))
  await waitForSlow(() => expect(submits()).toBe(1))

  const recent = screen.getByRole('region', { name: 'Последние сообщения' })
  expect(recent).toHaveTextContent('прочитано')
  expect(recent).toHaveTextContent('не доставлено · код 131026')
  expect(recent).not.toHaveTextContent('996')
})

test('кнопка уведомления «WhatsApp клиники отключился» (?screen=whatsapp) открывает «Настройки → WhatsApp»', () => {
  expect(readDeepLink('?screen=whatsapp')).toEqual({ page: 'settings', tab: 'whatsapp' })
})

test('подписи статусов WhatsApp', () => {
  expect(markText({ kind: 'REMINDER', status: 'DELIVERED' })).toBe('📲 WhatsApp: доставлено')
  expect(markText({ kind: 'SOON', status: 'READ' })).toBe('📲 WhatsApp: прочитано')
  expect(markText({ kind: 'REMINDER', status: 'FAILED' })).toBe('📲 WhatsApp: не доставлено')
  expect(markText(undefined)).toBeNull()
  expect(statusText('QUEUED')).toBe('отправляется')
  expect(kindText('CONFIRMATION')).toBe('Вы записаны')
  expect(templateStatusText(undefined)).toBe('не отправлен')
})

test('«Запись через WhatsApp»: готовая ссылка wa.me с «Записаться» — скопировать и QR; не подключён — блока нет', async () => {
  const link = 'https://wa.me/996555900900?text=%D0%97%D0%B0%D0%BF%D0%B8%D1%81%D0%B0%D1%82%D1%8C%D1%81%D1%8F'
  backend({ ...connected, bookingLink: link })
  const user = userEvent.setup()
  renderApp()
  openItem('whatsapp')
  const box = await screen.findByRole('region', { name: 'Запись через WhatsApp' })
  expect(within(box).getByRole('link', { name: 'wa.me/996555900900?text=Записаться' })).toHaveAttribute('href', link)
  expect(box).toHaveTextContent('Чат WhatsApp')
  await user.click(within(box).getByRole('button', { name: 'Скопировать' }))
  expect(await navigator.clipboard.readText()).toBe(link)
  expect(await within(box).findByText('Ссылка скопирована')).toBeInTheDocument()
  expect(await within(box).findByRole('img', { name: 'QR-код записи через WhatsApp' })).toHaveAttribute('data-link', link)
  expect(within(box).getByRole('button', { name: 'Скачать QR' })).toBeInTheDocument()
})

test('«Запись через WhatsApp» не показывается без ссылки (WhatsApp не подключён или выключен)', async () => {
  backend(connected)
  renderApp()
  openItem('whatsapp')
  await screen.findByRole('region', { name: 'Что отправлять' })
  expect(screen.queryByRole('region', { name: 'Запись через WhatsApp' })).not.toBeInTheDocument()
})

test('«ИИ-администратор в WhatsApp»: галочка уходит на сервер; без «ИИ отвечает пациентам» — подсказка про «Настройки → ИИ»', async () => {
  const puts: unknown[] = []
  backend({ ...connected, aiReady: false })
  server.use(http.put('*/api/clinic/whatsapp/ai', async ({ request }) => {
    const body = (await request.json()) as Schemas['WhatsAppControllerAi']
    puts.push(body)
    return HttpResponse.json({ ...connected, aiReady: false, aiAnswers: Boolean(body.on) } satisfies View)
  }))
  renderApp()
  openItem('whatsapp')
  const box = await screen.findByRole('region', { name: 'ИИ-администратор' })
  const check = within(box).getByRole('checkbox', { name: /ИИ отвечает на вопросы в WhatsApp/ })
  expect(check).not.toBeChecked()
  await userEvent.click(check)
  await waitForSlow(() => expect(puts).toEqual([{ on: true }]))
  expect(await within(box).findByRole('status')).toHaveTextContent('«Настройки → ИИ»')
})

test('«Распознавать голосовые»: только если настроено на сервере; галочка уходит на сервер, рядом — про внешний сервис и ГАЗПД', async () => {
  const puts: unknown[] = []
  backend({ ...connected, voiceAvailable: true })
  server.use(http.put('*/api/clinic/whatsapp/voice', async ({ request }) => {
    const body = (await request.json()) as Schemas['WhatsAppControllerVoice']
    puts.push(body)
    return HttpResponse.json({ ...connected, voiceAvailable: true, voiceText: Boolean(body.on) } satisfies View)
  }))
  renderApp()
  openItem('whatsapp')
  const box = await screen.findByRole('region', { name: 'Голосовые сообщения' })
  expect(box).toHaveTextContent('внешний сервис распознавания')
  expect(box).toHaveTextContent('ГАЗПД')
  const check = within(box).getByRole('checkbox', { name: /Распознавать голосовые/ })
  expect(check).not.toBeChecked()
  await userEvent.click(check)
  await waitForSlow(() => expect(puts).toEqual([{ on: true }]))
  await waitForSlow(() => expect(check).toBeChecked())
})

test('«Распознавать голосовые» не показываем, пока на сервере не настроено', async () => {
  backend(connected)
  renderApp()
  openItem('whatsapp')
  await screen.findByRole('region', { name: 'ИИ-администратор' })
  expect(screen.queryByRole('region', { name: 'Голосовые сообщения' })).not.toBeInTheDocument()
})

test('«Форма записи в WhatsApp»: опубликовать, ошибка Meta и что мешает', async () => {
  let posts = 0
  backend({ ...connected, flow: { published: false, error: 'INVALID_PROPERTY' } })
  server.use(http.post('*/api/clinic/whatsapp/flow', () => {
    posts++
    return HttpResponse.json({ ...connected, flow: { published: true, publishedAt: '2026-12-05T06:00:00Z' } } satisfies View)
  }))
  renderApp()
  openItem('whatsapp')
  const box = await screen.findByRole('region', { name: 'Форма записи в WhatsApp' })
  expect(box).toHaveTextContent('Не опубликована')
  expect(within(box).getByRole('alert')).toHaveTextContent('Meta не приняла форму: INVALID_PROPERTY')
  await userEvent.click(within(box).getByRole('button', { name: 'Опубликовать форму записи' }))
  await waitForSlow(() => expect(posts).toBe(1))
  expect(await within(box).findByText(/Опубликована/)).toBeInTheDocument()
  expect(within(box).getByRole('button', { name: 'Опубликовать заново' })).toBeInTheDocument()
})

test('«Форма записи в WhatsApp»: нет https-адреса — кнопки нет, причина словами', async () => {
  backend({ ...connected, flow: { published: false, blocker: 'У Tish нет https-адреса (PUBLIC_URL) — Meta не примет адрес формы' } })
  renderApp()
  openItem('whatsapp')
  const box = await screen.findByRole('region', { name: 'Форма записи в WhatsApp' })
  expect(box).toHaveTextContent('PUBLIC_URL')
  expect(within(box).queryByRole('button')).not.toBeInTheDocument()
})

describe('«Подключить WhatsApp» (Embedded Signup)', () => {
  const signup = { appId: '1000200030004000', configId: '5000600070008000', graphVersion: 'v23.0' }
  afterEach(() => { delete window.FB })

  type Login = (callback: (r: { authResponse?: { code?: string } | null }) => void, options: Record<string, unknown>) => void
  const fromMeta = (payload: unknown, origin = 'https://www.facebook.com') =>
    window.dispatchEvent(new MessageEvent('message', { origin, data: JSON.stringify(payload) }))

  async function pressConnect(login: Login, posted: unknown[] = []) {
    window.FB = { init: vi.fn(), login }
    backend({ ...notConnected, available: true, signup })
    server.use(http.post('*/api/clinic/whatsapp/signup', async ({ request }) => {
      posted.push(await request.json())
      return HttpResponse.json({ ...connected, embedded: true, coexistence: true } satisfies View)
    }))
    renderApp()
    openItem('whatsapp')
    const box = await screen.findByRole('region', { name: 'Не подключён' })
    expect(box).not.toHaveTextContent('Подключение — через владельца Tish')
    await userEvent.click(within(box).getByRole('button', { name: 'Подключить WhatsApp' }))
    return box
  }

  test('v5: окно Meta → событие с аккаунтом и «в приложении WhatsApp Business» → код и аккаунт на сервер → подключён', async () => {
    const bodies: unknown[] = []
    const login = vi.fn<Login>((callback, options) => {
      // v5: версия в extras, sessionInfoVersion и featureType не нужны (coexistence включён по умолчанию)
      expect(options).toMatchObject({ config_id: signup.configId, response_type: 'code', extras: { version: 'v5' } })
      expect(options.extras).not.toHaveProperty('sessionInfoVersion')
      expect(options.extras).not.toHaveProperty('features')
      // Окно Meta сообщает аккаунт и номер (вымышленные), затем отдаёт код
      fromMeta({ type: 'WA_EMBEDDED_SIGNUP', event: 'FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING',
        data: { phone_number_id: '990011223344', is_on_biz_app: true, messaging_account_ids: ['880011223344'], primary_waac_ids: [] } })
      callback({ authResponse: { code: 'test-code' } })
    })
    await pressConnect(login, bodies)
    expect(await screen.findByRole('region', { name: 'Подключение' })).toHaveTextContent('Подключён кнопкой «Подключить WhatsApp»')
    expect(bodies).toEqual([{ code: 'test-code', wabaId: '880011223344', phoneNumberId: '990011223344', coexistence: true }])
  })

  test('новый номер (FINISH, v4-ответ с waba_id) — без coexistence: Tish регистрирует номер сам', async () => {
    const bodies: unknown[] = []
    await pressConnect((callback) => {
      fromMeta({ type: 'WA_EMBEDDED_SIGNUP', event: 'FINISH', data: { waba_id: '880011223355', phone_number_id: '990011223355', business_id: '1' } })
      callback({ authResponse: { code: 'test-code-2' } })
    }, bodies)
    await screen.findByRole('region', { name: 'Подключение' })
    expect(bodies).toEqual([{ code: 'test-code-2', wabaId: '880011223355', phoneNumberId: '990011223355', coexistence: false }])
  })

  test('закрыл окно (CANCEL) — ничего не отправляем; сообщения не с facebook.com не учитываем', async () => {
    const bodies: unknown[] = []
    const box = await pressConnect((callback) => {
      fromMeta({ type: 'WA_EMBEDDED_SIGNUP', event: 'FINISH', data: { waba_id: '1' } }, 'https://evil.example')
      fromMeta({ type: 'WA_EMBEDDED_SIGNUP', event: 'CANCEL', data: { current_step: 'PHONE_NUMBER_SETUP' } })
      callback({ authResponse: null })
    }, bodies)
    expect(await within(box).findByRole('status')).toHaveTextContent('Окно Meta закрыто — WhatsApp не подключён')
    expect(bodies).toEqual([])
  })

  test('ошибка в окне Meta (ERROR) — по-русски, с кодом для поддержки, английский текст Meta не показываем', async () => {
    const bodies: unknown[] = []
    const box = await pressConnect((callback) => {
      fromMeta({ type: 'WA_EMBEDDED_SIGNUP', event: 'ERROR',
        data: { error_message: 'Your verified name violates WhatsApp guidelines.', error_code: 524126, session_id: 'f34b51dab5e0498', timestamp: '1746041036000' } })
      callback({ authResponse: null })
    }, bodies)
    const alert = await within(box).findByRole('alert')
    expect(alert).toHaveTextContent('В окне Meta ошибка (код 524126)')
    expect(alert).not.toHaveTextContent('verified name')
    expect(bodies).toEqual([])
  })

  test('Meta сбросила токен (tokenInvalid): предупреждение наверху и «Подключить WhatsApp» — после подключения предупреждения нет', async () => {
    const bodies: unknown[] = []
    window.FB = { init: vi.fn(), login: (callback) => {
      fromMeta({ type: 'WA_EMBEDDED_SIGNUP', event: 'FINISH', data: { waba_id: '880011223377', phone_number_id: '990011223377' } })
      callback({ authResponse: { code: 'test-code-3' } })
    } }
    backend({ ...connected, embedded: true, tokenInvalid: true, signup })
    server.use(http.post('*/api/clinic/whatsapp/signup', async ({ request }) => {
      bodies.push(await request.json())
      return HttpResponse.json({ ...connected, embedded: true, tokenInvalid: false, signup } satisfies View)
    }))
    renderApp()
    openItem('whatsapp')
    const box = await screen.findByRole('region', { name: 'WhatsApp отключился' })
    expect(within(box).getByRole('alert')).toHaveTextContent('WhatsApp клиники отключился: Meta сбросила доступ.')
    expect(box).toHaveTextContent('Нажмите «Подключить WhatsApp» — это минута, номер и переписка сохранятся.')
    // Предупреждение — первым блоком экрана, до «Подключение»
    const regions = screen.getAllByRole('region').map((r) => r.getAttribute('aria-label'))
    expect(regions.indexOf('WhatsApp отключился')).toBeLessThan(regions.indexOf('Подключение'))
    await userEvent.click(within(box).getByRole('button', { name: 'Подключить WhatsApp' }))
    await waitForSlow(() => expect(screen.queryByRole('region', { name: 'WhatsApp отключился' })).not.toBeInTheDocument())
    expect(bodies).toEqual([{ code: 'test-code-3', wabaId: '880011223377', phoneNumberId: '990011223377', coexistence: false }])
  })

  test('токен сброшен, а кнопки подключения на сервере нет — «Напишите в поддержку Tish»', async () => {
    backend({ ...connected, tokenInvalid: true })
    renderApp()
    openItem('whatsapp')
    const box = await screen.findByRole('region', { name: 'WhatsApp отключился' })
    expect(box).toHaveTextContent('Напишите в поддержку Tish')
    expect(within(box).queryByRole('button')).not.toBeInTheDocument()
  })

  test('закрыл окно на последнем шаге, не нажав «Готово» — кода нет: подсказка, на сервер ничего', async () => {
    const bodies: unknown[] = []
    const box = await pressConnect((callback) => {
      fromMeta({ type: 'WA_EMBEDDED_SIGNUP', event: 'FINISH', data: { waba_id: '880011223366', phone_number_id: '990011223366' } })
      callback({ authResponse: null })
    }, bodies)
    expect(await within(box).findByRole('alert')).toHaveTextContent('нажмите там «Готово»')
    expect(bodies).toEqual([])
  })
})

test('«Отключить WhatsApp» (подключён кнопкой): переспрашиваем, после — «Не подключён»; Meta не ответила — предупреждение', async () => {
  backend({ ...connected, embedded: true, coexistence: true })
  let posts = 0
  server.use(http.post('*/api/clinic/whatsapp/disconnect', () => {
    posts++
    return HttpResponse.json({ view: { ...notConnected, available: true }, warning: 'Meta не ответила на отписку — проверьте приложение в кабинете Meta.' } satisfies
      Schemas['WhatsAppAdminDisconnected'])
  }))
  const user = userEvent.setup()
  renderApp()
  openItem('whatsapp')
  const box = await screen.findByRole('region', { name: 'Подключение' })
  expect(box).toHaveTextContent('ИИ и меню 3 часа этому пациенту не отвечают')
  await user.click(within(box).getByRole('button', { name: 'Отключить WhatsApp' }))
  const dialog = await screen.findByRole('alertdialog')
  expect(dialog).toHaveTextContent('Номер останется в приложении WhatsApp Business')
  await user.click(within(dialog).getByRole('button', { name: 'Отключить' }))
  expect(await screen.findByRole('status')).toHaveTextContent('WhatsApp отключён')
  expect(screen.getByRole('alert')).toHaveTextContent('Meta не ответила на отписку')
  expect(await screen.findByRole('region', { name: 'Не подключён' })).toBeInTheDocument()
  expect(posts).toBe(1)
})

test('подключён через владельца Tish — кнопки «Отключить» нет, подсказка про поддержку', async () => {
  backend(connected)
  renderApp()
  openItem('whatsapp')
  const box = await screen.findByRole('region', { name: 'Подключение' })
  expect(box).toHaveTextContent('отключить: напишите в поддержку Tish')
  expect(within(box).queryByRole('button', { name: 'Отключить WhatsApp' })).not.toBeInTheDocument()
})

describe('Свой номер у каждого врача (V440 бэкенда)', () => {
  const doctorLine: View['doctors'][number] = {
    doctorId: 7, doctorName: 'Бермет Касымова', displayPhone: '+996 555 220 033', active: true, working: true, tokenInvalid: false,
    coexistence: false, approved: 20, total: 24, approvedKinds: ['REMINDER'],
  }

  test('руководитель выбирает «Свой номер у каждого врача» — режим уходит на сервер, видны номера врачей и «Отключить»', async () => {
    backend(connected)
    const modes: unknown[] = []
    let off = 0
    server.use(
      http.put('*/api/clinic/whatsapp/mode', async ({ request }) => {
        modes.push(await request.json())
        return HttpResponse.json({ ...connected, mode: 'DOCTORS', doctors: [doctorLine] } satisfies View)
      }),
      http.post('*/api/clinic/whatsapp/doctors/7/disconnect', () => {
        off++
        return HttpResponse.json({ view: { ...connected, mode: 'DOCTORS', doctors: [] } } satisfies Schemas['WhatsAppAdminDisconnected'])
      }),
    )
    const user = userEvent.setup()
    renderApp()
    openItem('whatsapp')
    const mode = await screen.findByRole('region', { name: 'С какого номера писать' })
    expect(within(mode).getByRole('radio', { name: /Один номер клиники \(для регистратора\)/ })).toBeChecked()
    await user.click(within(mode).getByRole('radio', { name: /Свой номер у каждого врача/ }))
    await waitForSlow(() => expect(modes).toEqual([{ mode: 'DOCTORS' }]))

    const lines = await screen.findByRole('region', { name: 'Номера врачей' })
    expect(lines).toHaveTextContent('Бермет Касымова')
    expect(lines).toHaveTextContent('+996 555 220 033')
    expect(lines).toHaveTextContent('утверждено 20 из 24')
    await user.click(within(lines).getByRole('button', { name: 'Отключить' }))
    await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Отключить' }))
    await waitForSlow(() => expect(off).toBe(1))
    expect(await screen.findByText(/Пока ни один врач не подключил свой номер/)).toBeInTheDocument()
  })

  test('счётчик месяца: шаблонов, служебных и рекламных, ≈ сом и по номерам; без сообщений — «не было»', async () => {
    backend({
      ...connected, mode: 'DOCTORS', doctors: [doctorLine],
      cost: { total: 12, utility: 10, marketing: 2, authentication: 0, som: 17, delivered: true, marketingSom: 5, lines: [
        { name: 'Номер клиники', total: 4, som: 3 }, { doctorId: 7, name: 'Бермет Касымова', total: 8, som: 14 },
      ] },
    })
    renderApp()
    openItem('whatsapp')
    const cost = await screen.findByRole('region', { name: 'Стоимость' })
    expect(cost).toHaveTextContent('Доставлено 12 сообщений-шаблонов (служебных 10, рекламных 2) ≈ 17 сом')
    expect(within(cost).getByRole('list', { name: 'По номерам' })).toHaveTextContent('Бермет Касымова8 · ≈ 14 сом')
    expect(cost).toHaveTextContent('списывает Meta с карты клиники')
  })

  test('номер клиники в режиме врачей необязателен: «Номер клиники — необязательно», без блока «Не подключён»', async () => {
    backend({ ...notConnected, available: true, connected: true, mode: 'DOCTORS', doctors: [doctorLine],
      signup: { appId: '1', configId: '2', graphVersion: 'v23.0' } })
    renderApp()
    openItem('whatsapp')
    expect(await screen.findByRole('region', { name: 'Номер клиники' })).toHaveTextContent('необязательно')
    expect(screen.queryByRole('region', { name: 'Не подключён' })).not.toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Шаблоны' })).not.toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Стоимость' })).toHaveTextContent('Платных сообщений пока не было')
  })

  test('ссылка из бота «ваш WhatsApp отключился» (?screen=profile) открывает «Мой профиль»', () => {
    expect(readDeepLink('?screen=profile')).toEqual({ page: 'me', tab: 'profile' })
  })
})
