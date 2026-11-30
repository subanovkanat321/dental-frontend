import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { me, renderApp } from '../test/fixtures'
import { server } from '../test/server'
import { choose } from '../test/select'
import { waitForSlow } from '../test/wait'

beforeEach(() => {
  window.location.hash = '/patients'
})
afterEach(() => {
  window.location.hash = ''
})

const card = (p: Schemas['PatientView']) => ({ patient: p, done: 0, noShow: 0, cancelled: 0, upcoming: [], past: [] })

test('новый пациент: такой номер уже есть — «это другой человек», потом карточка', async () => {
  const bodies: Schemas['PatientRequest'][] = []
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/patients/recent', () => HttpResponse.json([])),
    http.get('*/api/appointments/debts', () => HttpResponse.json([])),
    http.post('*/api/patients', async ({ request }) => {
      const body = await request.json() as Schemas['PatientRequest']
      bodies.push(body)
      if (!body.allowDuplicate) {
        return HttpResponse.json({ status: 409, code: 'duplicate-patient', detail: 'Пациент с этим номером уже есть',
          patient: { id: 5, fullName: 'Айгуль С.', phone: '996700111222' } }, { status: 409 })
      }
      return HttpResponse.json({ id: 9, fullName: body.fullName, phone: '996700111222' }, { status: 201 })
    }),
    http.get('*/api/appointments/by-patient/9', () => HttpResponse.json(card({ id: 9, fullName: 'Айгуль Т.', phone: '996700111222', telegram: false }))),
  )
  const user = userEvent.setup()
  renderApp()
  await user.click(await screen.findByRole('button', { name: '＋ Новый пациент' }))
  const form = screen.getByRole('form', { name: 'Новый пациент' })
  await user.type(within(form).getByRole('textbox', { name: 'Имя пациента' }), 'Айгуль Т.')
  await user.type(within(form).getByRole('textbox', { name: 'Телефон' }), '700 111 222')
  await user.click(within(form).getByRole('button', { name: 'Сохранить' }))
  expect(await within(form).findByRole('alert')).toHaveTextContent('Пациент с этим номером уже есть: Айгуль С., +996 700 111 222')
  await user.click(within(form).getByRole('button', { name: 'Это другой человек — создать' }))
  expect(await screen.findByRole('complementary', { name: 'Карточка пациента' })).toHaveTextContent('Айгуль Т.')
  expect(bodies.map((b) => [b.phone, b.allowDuplicate])).toEqual([['+996700111222', false], ['+996700111222', true]])
})

test('карточка пациента: изменить место работы и откуда узнал', async () => {
  let saved: unknown = null
  const p = { id: 2, fullName: 'Айгуль Т.', phone: '996700333444', telegram: false }
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/patients/recent', () => HttpResponse.json([p])),
    http.get('*/api/appointments/debts', () => HttpResponse.json([])),
    http.get('*/api/appointments/by-patient/2', () => HttpResponse.json(card(p))),
    http.put('*/api/patients/2', async ({ request }) => {
      saved = await request.json()
      return HttpResponse.json({ ...p, workplace: 'школа №5', sourceId: 16 })
    }),
  )
  const user = userEvent.setup()
  renderApp()
  await user.click(await screen.findByRole('button', { name: 'Айгуль Т.' }))
  const panel = screen.getByRole('complementary', { name: 'Карточка пациента' })
  // ✏️ в шапке карточки — с любой вкладки сразу форма данных пациента
  await user.click(await within(panel).findByRole('button', { name: 'Изменить данные пациента' }))
  const form = within(panel).getByRole('form', { name: 'Данные пациента' })
  expect(within(form).getByRole('textbox', { name: 'Телефон' })).toHaveValue('700 333 444')
  await user.type(within(form).getByRole('textbox', { name: 'Место работы' }), 'школа №5')
  await choose(within(form).getByRole('combobox', { name: 'Откуда узнал о клинике' }), '🤝 Посоветовали знакомые')
  // Скрытый вариант новому пациенту не предлагается
  await user.click(within(form).getByRole('combobox', { name: 'Откуда узнал о клинике' }))
  expect(screen.queryByRole('option', { name: /Реклама/ })).toBeNull()
  await user.keyboard('{Escape}')
  await user.click(within(form).getByRole('button', { name: 'Сохранить' }))
  expect(await within(panel).findByRole('button', { name: 'Изменить данные пациента' })).toBeInTheDocument()
  expect(saved).toEqual({ fullName: 'Айгуль Т.', phone: '+996700333444', allowDuplicate: false, workplace: 'школа №5', sourceId: 16 })
})

test('карточка пациента: «откуда узнал» — во вкладке «Прочее», не в шапке; выбирается одним нажатием', async () => {
  let saved: Record<string, unknown> | null = null
  const p = { id: 3, fullName: 'Бакыт М.', phone: '996700555666', workplace: 'школа №5', telegram: false }
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/patients/recent', () => HttpResponse.json([p])),
    http.get('*/api/appointments/debts', () => HttpResponse.json([])),
    http.get('*/api/appointments/by-patient/3', () => HttpResponse.json(card(saved ? { ...p, sourceId: 11 } : p))),
    http.put('*/api/patients/3', async ({ request }) => {
      saved = await request.json() as Record<string, unknown>
      return HttpResponse.json({ ...p, sourceId: 11 })
    }),
  )
  const user = userEvent.setup()
  renderApp()
  await user.click(await screen.findByRole('button', { name: 'Бакыт М.' }))
  const panel = screen.getByRole('complementary', { name: 'Карточка пациента' })
  // В шапке карточки вопроса нет — только во вкладке «Прочее»
  await within(panel).findByRole('tab', { name: 'Прочее' })
  expect(within(panel).queryByRole('group', { name: 'Откуда узнал о клинике' })).not.toBeInTheDocument()
  await user.click(within(panel).getByRole('tab', { name: 'Прочее' }))
  const source = await within(panel).findByRole('group', { name: 'Откуда узнал о клинике' })
  expect(source).toHaveTextContent('Откуда узнал о клинике?')
  await user.click(within(source).getByRole('button', { name: '📱 Instagram' }))
  await waitForSlow(() => expect(saved).toMatchObject({ fullName: 'Бакыт М.', phone: '+996700555666', workplace: 'школа №5', sourceId: 11 }))
  // Указано — коротко и карандаш «Изменить», кнопки-варианты спрятаны
  expect(await within(panel).findByRole('button', { name: 'Изменить, откуда узнал' })).toBeInTheDocument()
  expect(within(panel).getByRole('group', { name: 'Откуда узнал о клинике' })).toHaveTextContent('📱 Instagram')
})

test('админ: «＋ Свой вариант» в «Откуда узнал» — вариант добавлен в список клиники и сразу выбран пациенту', async () => {
  let saved: Record<string, unknown> | null = null
  let added: Record<string, unknown> | null = null
  const p = { id: 3, fullName: 'Бакыт М.', phone: '996700555666', telegram: false }
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json({ ...me, admin: true })),
    http.get('*/api/patients/recent', () => HttpResponse.json([p])),
    http.get('*/api/appointments/debts', () => HttpResponse.json([])),
    http.get('*/api/appointments/by-patient/3', () => HttpResponse.json(card(saved ? { ...p, sourceId: 77 } : p))),
    http.post('*/api/patient-sources', async ({ request }) => {
      added = await request.json() as Record<string, unknown>
      return HttpResponse.json([{ id: 11, emoji: '📱', title: 'Instagram', active: true }, { id: 77, emoji: '', title: 'Ярмарка здоровья', active: true }])
    }),
    http.put('*/api/patients/3', async ({ request }) => {
      saved = await request.json() as Record<string, unknown>
      return HttpResponse.json({ ...p, sourceId: 77 })
    }),
  )
  const user = userEvent.setup()
  renderApp()
  await user.click(await screen.findByRole('button', { name: 'Бакыт М.' }))
  const panel = screen.getByRole('complementary', { name: 'Карточка пациента' })
  await user.click(await within(panel).findByRole('tab', { name: 'Прочее' }))
  await user.click(await within(panel).findByRole('button', { name: '＋ Свой вариант' }))
  await user.type(within(panel).getByRole('textbox', { name: 'Название варианта' }), 'Ярмарка здоровья')
  await user.click(within(panel).getByRole('button', { name: 'Добавить' }))
  await waitForSlow(() => expect(added).toMatchObject({ title: 'Ярмарка здоровья' }))
  await waitForSlow(() => expect(saved).toMatchObject({ sourceId: 77 }))
})

describe('новый пациент: номер из телефона, а не руками', () => {
  // Пациенты вымышленные
  function openForm() {
    server.use(
      http.get('*/api/patient/me', () => HttpResponse.json(me)),
      http.get('*/api/patients/recent', () => HttpResponse.json([])),
      http.get('*/api/appointments/debts', () => HttpResponse.json([])),
    )
    renderApp()
    return screen.findByRole('button', { name: '＋ Новый пациент' })
  }
  afterEach(() => {
    Reflect.deleteProperty(navigator, 'contacts')
    Reflect.deleteProperty(navigator, 'clipboard')
  })

  test('Android (Contact Picker): круглая кнопка «Выбрать из контактов» в поле номера — имя и номер (9 цифр без 0) в форме', async () => {
    const select = vi.fn(() => Promise.resolve([{ name: ['Бакыт Асанов'], tel: ['0700 11-22-33'] }]))
    Object.defineProperty(navigator, 'contacts', { value: { select }, configurable: true })
    await userEvent.click(await openForm())
    const form = screen.getByRole('form', { name: 'Новый пациент' })
    expect(within(form).queryByRole('button', { name: '📋 Вставить номер' })).toBeNull()
    // Ссылки «📇 Из контактов телефона» под полем больше нет — кнопка в самом поле (2026-11-30)
    expect(within(form).queryByRole('button', { name: '📇 Из контактов телефона' })).toBeNull()
    await userEvent.click(within(form).getByRole('button', { name: 'Выбрать из контактов' }))

    expect(select).toHaveBeenCalledWith(['name', 'tel'])
    expect(await within(form).findByLabelText('Имя пациента')).toHaveValue('Бакыт Асанов')
    expect(within(form).getByRole('textbox', { name: 'Телефон' })).toHaveValue('700 112 233')
  })

  test('iPhone (Safari): записной книжки нет — кнопка «Выбрать из контактов» ставит курсор в имя и подсказывает «Автозаполнение контакта»', async () => {
    Object.defineProperty(navigator, 'userAgent', { value: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)', configurable: true })
    try {
      await userEvent.click(await openForm())
      const form = screen.getByRole('form', { name: 'Новый пациент' })
      // Поля открыты автозаполнению Safari: имя и номер контакта — над клавиатурой
      expect(within(form).getByLabelText('Имя пациента')).toHaveAttribute('autocomplete', 'name')
      expect(within(form).getByRole('textbox', { name: 'Телефон' })).toHaveAttribute('autocomplete', 'tel')
      // В буфере номера нет — курсор в имя и подсказка, как скопировать номер в «Контактах»
      await userEvent.click(within(form).getByRole('button', { name: 'Выбрать из контактов' }))
      expect(within(form).getByLabelText('Имя пациента')).toHaveFocus()
      await waitForSlow(() => expect(within(form).getByRole('status')).toHaveTextContent('удерживайте номер → «Скопировать»'))
      // Скопировали номер в «Контактах» — второе нажатие 👤 ставит его в форму
      Object.defineProperty(navigator, 'clipboard', { value: { readText: () => Promise.resolve('+996 555 12 34 56') }, configurable: true })
      await userEvent.click(within(form).getByRole('button', { name: 'Выбрать из контактов' }))
      await waitForSlow(() => expect(within(form).getByRole('textbox', { name: 'Телефон' })).toHaveValue('555 123 456'))
      // Запасной путь остаётся
      expect(within(form).getByRole('button', { name: '📋 Вставить номер' })).toBeInTheDocument()
    } finally {
      Reflect.deleteProperty(navigator, 'userAgent')
      Reflect.deleteProperty(navigator, 'clipboard')
    }
  })

  test('компьютер: ни круглой кнопки, ни автозаполнения контакта', async () => {
    await userEvent.click(await openForm())
    const form = screen.getByRole('form', { name: 'Новый пациент' })
    expect(within(form).queryByRole('button', { name: 'Выбрать из контактов' })).toBeNull()
    expect(within(form).getByRole('textbox', { name: 'Телефон' })).toHaveAttribute('autocomplete', 'off')
  })

  test('записной книжки нет (iPhone, Telegram): «📋 Вставить номер» из буфера; имя, что уже ввели, без имени в буфере не стираем', async () => {
    Object.defineProperty(navigator, 'clipboard', { value: { readText: () => Promise.resolve('+996 555 12-34-56') }, configurable: true })
    await userEvent.click(await openForm())
    const form = screen.getByRole('form', { name: 'Новый пациент' })
    expect(within(form).queryByRole('button', { name: '📇 Из контактов телефона' })).toBeNull()
    await userEvent.type(within(form).getByLabelText('Имя пациента'), 'Айгуль')
    await userEvent.click(within(form).getByRole('button', { name: '📋 Вставить номер' }))

    expect(await within(form).findByRole('textbox', { name: 'Телефон' })).toHaveValue('555 123 456')
    expect(within(form).getByLabelText('Имя пациента')).toHaveValue('Айгуль')
  })
})
