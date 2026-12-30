import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { me, renderApp, openItem } from '../test/fixtures'
import { server } from '../test/server'
import { choose } from '../test/select'
import { waitForSlow } from '../test/wait'

beforeEach(() => {
  window.location.hash = '/settings/doctors'
  server.use(http.get('*/web/config', () => HttpResponse.json({ botUsername: 'tish_test_bot' })))
})
afterEach(() => {
  window.location.hash = ''
})

const doctors: Schemas['DoctorAdminView'][] = [
  { id: 1, fullName: 'Айгерим Садыкова', about: 'терапевт', active: true, telegramId: 111, role: 'ADMIN', phoneOnly: false },
  { id: 2, fullName: 'Дастан Т.', about: '', active: true, phoneOnly: false },
]

test('админ: карточка врача, который ещё не вошёл, — «Роли», черновик профиля, часы строкой-ссылкой, ссылка-приглашение; снять «Врач» — с подтверждением', async () => {
  const saved: Record<string, unknown> = {}
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/doctors/admin', () => HttpResponse.json(doctors)),
    http.put('*/api/doctors/:id/profile', async ({ request }) => {
      saved.profile = await request.json()
      return HttpResponse.json(doctors[1])
    }),
    http.put('*/api/staff/roles', async ({ request }) => {
      saved.roles = await request.json()
      return new HttpResponse(null, { status: 204 })
    }),
    http.get('*/api/doctors/:id/hours', () => HttpResponse.json({ custom: false, days: [] } satisfies Schemas['DoctorHoursView'])),
    http.post('*/api/doctors/:id/invite', () => HttpResponse.json({ token: 'abc123' } satisfies Schemas['DoctorInvitesInvite'])),
  )
  const asked = vi.spyOn(window, 'confirm').mockReturnValue(true)
  const user = userEvent.setup()
  renderApp()

  const table = await screen.findByRole('table', { name: 'Персонал' })
  expect(within(table).getByText(/ждём входа — пригласите в карточке/)).toBeInTheDocument()
  // Одна кнопка добавления — прежних «+ Добавить врача» и форм внизу нет
  expect(screen.getByRole('button', { name: '＋ Добавить сотрудника' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: '+ Добавить врача' })).not.toBeInTheDocument()
  expect(screen.queryByRole('form', { name: 'Пригласить сотрудника' })).not.toBeInTheDocument()
  await user.click(within(table).getByRole('button', { name: 'Дастан Т.' }))
  const panel = await screen.findByRole('complementary', { name: 'Врач' })
  for (const name of ['Роли', 'Для пациентов', 'Работа', 'Вход']) {
    expect(within(panel).getByRole('region', { name })).toBeInTheDocument()
  }
  expect(within(panel).queryByRole('textbox', { name: /Telegram id/ })).not.toBeInTheDocument()

  const patients = within(panel).getByRole('region', { name: 'Для пациентов' })
  expect(patients).toHaveTextContent('Врач ещё не вошёл — можно заполнить черновик')
  // Фото нет — рисунок, как на сайте клиники, и подсказка загрузить своё
  expect(patients).toHaveTextContent('Пока фото нет — на сайте клиники рисунок')
  expect(patients.querySelector('svg.doctor-art')).not.toBeNull()
  const form = within(patients).getByRole('form', { name: 'Данные врача' })
  await user.type(within(form).getByRole('textbox', { name: /Кратко/ }), 'хирург')
  await user.click(within(form).getByRole('button', { name: 'Сохранить' }))
  expect(await within(panel).findByText('Профиль врача сохранён')).toBeInTheDocument()
  expect(saved.profile).toEqual({ fullName: 'Дастан Т.', about: 'хирург' })

  // Часы — не редактором в карточке, а строкой-ссылкой в «Рабочее время → График» (cardhours.test.tsx)
  expect(await within(panel).findByRole('button', { name: 'Часы работы: как у клиники — открыть в «Рабочем времени»' })).toBeInTheDocument()
  expect(within(panel).queryByRole('button', { name: 'Свои часы' })).not.toBeInTheDocument()

  const access = within(panel).getByRole('region', { name: 'Вход' })
  expect(access).toHaveTextContent('Ждём входа')
  await user.click(within(access).getByRole('button', { name: 'Пригласить по ссылке' }))
  expect(await within(access).findByRole('link', { name: `${window.location.origin}/invite#join_abc123` })).toBeInTheDocument()

  // Роль: врач без входа — роль в клинике не дать; «Врач скрыт» = скрыть, с подтверждением
  const roles = within(panel).getByRole('region', { name: 'Роли' })
  const field = within(roles).getByRole('combobox', { name: 'Роль' })
  expect(field).toHaveTextContent('Врач')
  expect(roles).toHaveTextContent('назначают тому, кто вошёл')
  await user.click(field)
  const list = await screen.findByRole('listbox')
  expect(within(list).getAllByRole('option').map((o) => o.dataset.value))
    .toEqual(['DOCTOR', 'ADMIN', 'ADMIN_DOCTOR', 'RECEPTION', 'RECEPTION_DOCTOR', 'ASSISTANT', 'HIDDEN'])
  expect(list.querySelector('[data-value="ADMIN"]')).toHaveAttribute('aria-disabled', 'true')
  await user.click(list.querySelector<HTMLElement>('[data-value="HIDDEN"]')!)
  await user.click(within(roles).getByRole('button', { name: 'Сохранить роль' }))
  await waitForSlow(() => expect(saved.roles).toEqual({ doctorId: 2, doctor: false }))
  expect(asked).toHaveBeenCalledWith(expect.stringContaining('Врач скроется: пациенты его не увидят'))
  vi.restoreAllMocks()
})

test('админ: у вошедшего врача фото, имя и «о себе» — только посмотреть; «Руководитель и врач» — списком «Роль»', async () => {
  const linked: Schemas['DoctorAdminView'] = { id: 3, fullName: 'Бермет К.', about: 'ортодонт, брекеты', active: true, telegramId: 333, photoUrl: '/doctors/3/photo?v=1', phoneOnly: false }
  let roles: unknown = null
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/doctors/admin', () => HttpResponse.json([...doctors, linked])),
    http.get('*/api/doctors/:id/hours', () => HttpResponse.json({ custom: false, days: [] } satisfies Schemas['DoctorHoursView'])),
    http.put('*/api/staff/roles', async ({ request }) => {
      roles = await request.json()
      return new HttpResponse(null, { status: 204 })
    }),
  )
  const user = userEvent.setup()
  renderApp()
  const table = await screen.findByRole('table', { name: 'Персонал' })
  await user.click(within(table).getByRole('button', { name: 'Бермет К.' }))
  const panel = await screen.findByRole('complementary', { name: 'Врач' })

  const patients = within(panel).getByRole('region', { name: 'Для пациентов' })
  // Фото, имя и «о себе» — только посмотреть; править руководитель может лишь «Телефон для пациентов» (V252)
  expect(await within(patients).findByRole('group', { name: 'Телефон для пациентов' })).toBeInTheDocument()
  expect(within(patients).getAllByRole('textbox').map((e) => e.getAttribute('aria-label'))).toEqual(['Телефон для пациентов'])
  expect(within(patients).getByRole('img', { name: 'Фото врача' })).toBeInTheDocument()
  // Пояснение — в «?», а не абзацем
  expect(patients).toHaveTextContent('Ведёт сам врач')
  await user.click(within(patients).getByRole('button', { name: 'Подсказка: Для пациентов' }))
  expect(patients).toHaveTextContent('Фото, имя и «о себе» врач заполняет сам — в «Моём профиле» (нажать на себя внизу меню).')

  const work = within(panel).getByRole('region', { name: 'Работа' })
  // «Работает» — теперь поле «Роль» в «Ролях»
  expect(within(work).queryByRole('checkbox', { name: 'Работает (показывать пациентам)' })).not.toBeInTheDocument()
  expect(within(work).getByRole('region', { name: 'Услуги врача' })).toBeInTheDocument()
  const access = within(panel).getByRole('region', { name: 'Вход' })
  expect(access).toHaveTextContent('✓ Telegram подключён')
  expect(access).not.toHaveTextContent('333')

  const box = within(panel).getByRole('region', { name: 'Роли' })
  const field = within(box).getByRole('combobox', { name: 'Роль' })
  expect(field).toHaveTextContent('Врач · своё расписание, пациенты и медкарты')
  // Флажков ролей больше нет — только допустимые сочетания в списке
  expect(within(box).queryByRole('checkbox')).not.toBeInTheDocument()
  await choose(field, 'ADMIN_DOCTOR')
  expect(field).toHaveTextContent('Руководитель и врач')
  await user.click(within(box).getByRole('button', { name: 'Сохранить роль' }))
  await waitForSlow(() => expect(roles).toEqual({ doctorId: 3, telegramId: 333, doctor: true, role: 'ADMIN' }))
})

test('«+ Добавить сотрудника»: врач по ссылке — ссылка и карточка; «Регистратура и врач» по номеру; ассистенту — врачи', async () => {
  const sent: Schemas['StaffControllerAddRequest'][] = []
  let list: Schemas['DoctorAdminView'][] = doctors
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/doctors/admin', () => HttpResponse.json(list)),
    http.get('*/api/doctors/:id/hours', () => HttpResponse.json({ custom: false, days: [] } satisfies Schemas['DoctorHoursView'])),
    http.post('*/api/staff', async ({ request }) => {
      const body = await request.json() as Schemas['StaffControllerAddRequest']
      sent.push(body)
      if (body.role === 'DOCTOR') {
        list = [...doctors, { id: 9, fullName: 'Бакыт', active: true, phoneOnly: false }]
        return HttpResponse.json({ doctorId: 9, start: 'join_new9', summary: 'врача, вход по ссылке' } satisfies Schemas['StaffRolesAdded'], { status: 201 })
      }
      if (body.login === 'PHONE') {
        return HttpResponse.json({ status: 409, code: 'phone-taken', detail: 'Этот номер уже работает в другой клинике' }, { status: 409 })
      }
      return HttpResponse.json({ inviteId: 'cc', start: 'staff_x', summary: 'ассистента' } satisfies Schemas['StaffRolesAdded'], { status: 201 })
    }),
  )
  const user = userEvent.setup()
  renderApp()
  await screen.findByRole('table', { name: 'Персонал' })
  await user.click(screen.getByRole('button', { name: '＋ Добавить сотрудника' }))
  let form = await screen.findByRole('form', { name: 'Добавить сотрудника' })
  await user.type(within(form).getByRole('textbox', { name: /Имя/ }), 'Бакыт')
  expect(within(form).getByRole('combobox', { name: 'Роль' })).toHaveTextContent('Врач')
  await user.click(within(form).getByRole('button', { name: 'Добавить' }))
  expect(await screen.findByRole('link', { name: `${window.location.origin}/invite#join_new9` })).toBeInTheDocument()
  expect(screen.getByText(/Отправьте её врачу/)).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Открыть карточку' }))
  expect(await screen.findByRole('complementary', { name: 'Врач' })).toHaveTextContent('Бакыт')

  // Регистратура, тоже ведёт приём, по номеру — номер занят: ошибка сервера в форме
  await user.click(screen.getByRole('button', { name: '＋ Добавить сотрудника' }))
  form = await screen.findByRole('form', { name: 'Добавить сотрудника' })
  await user.type(within(form).getByRole('textbox', { name: /Имя/ }), 'Айпери')
  await choose(within(form).getByRole('combobox', { name: 'Роль' }), 'RECEPTION_DOCTOR')
  await user.click(within(form).getByRole('button', { name: 'Номер телефона' }))
  expect(within(form).getByRole('button', { name: 'Добавить' })).toBeDisabled()
  await user.type(within(form).getByRole('textbox', { name: 'Номер телефона сотрудника' }), '700000011')
  await user.click(within(form).getByRole('button', { name: 'Добавить' }))
  expect(await within(form).findByRole('alert')).toHaveTextContent('Этот номер уже работает в другой клинике')

  // Ассистент — без врача «Добавить» недоступно; «позже» — сразу карточка приглашения
  await choose(within(form).getByRole('combobox', { name: 'Роль' }), 'ASSISTANT')
  await user.click(within(form).getByRole('button', { name: 'Позже' }))
  expect(within(form).getByRole('button', { name: 'Добавить' })).toBeDisabled()
  await user.click(within(form).getByRole('checkbox', { name: 'Дастан Т.' }))
  await user.click(within(form).getByRole('button', { name: 'Добавить' }))
  await waitForSlow(() => expect(sent).toHaveLength(3))
  expect(sent).toEqual([
    { fullName: 'Бакыт', role: 'DOCTOR', login: 'LINK' },
    { fullName: 'Айпери', role: 'RECEPTION', login: 'PHONE', alsoDoctor: true, phone: '+996700000011' },
    { fullName: 'Айпери', role: 'ASSISTANT', login: 'LATER', doctorIds: [2] },
  ])
})

test('«+ Добавить сотрудника»: каждый пункт списка «Роль» — своё тело запроса; ассистент без врачей не отправляется', async () => {
  const sent: Schemas['StaffControllerAddRequest'][] = []
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/doctors/admin', () => HttpResponse.json(doctors)),
    http.post('*/api/staff', async ({ request }) => {
      sent.push(await request.json() as Schemas['StaffControllerAddRequest'])
      return HttpResponse.json({ inviteId: 'cc', summary: 'ок' } satisfies Schemas['StaffRolesAdded'], { status: 201 })
    }),
  )
  const user = userEvent.setup()
  renderApp()
  await screen.findByRole('table', { name: 'Персонал' })
  const cases: [string, Partial<Schemas['StaffControllerAddRequest']>][] = [
    ['DOCTOR', { role: 'DOCTOR' }],
    ['ADMIN', { role: 'ADMIN', alsoDoctor: false }],
    ['ADMIN_DOCTOR', { role: 'ADMIN', alsoDoctor: true }],
    ['RECEPTION', { role: 'RECEPTION', alsoDoctor: false }],
    ['RECEPTION_DOCTOR', { role: 'RECEPTION', alsoDoctor: true }],
    ['ASSISTANT', { role: 'ASSISTANT', doctorIds: [1] }],
  ]
  for (const [choice] of cases) {
    await user.click(screen.getByRole('button', { name: '＋ Добавить сотрудника' }))
    const form = await screen.findByRole('form', { name: 'Добавить сотрудника' })
    await user.type(within(form).getByRole('textbox', { name: /Имя/ }), 'Тест')
    // Подпись серым — что может роль
    await user.click(within(form).getByRole('combobox', { name: 'Роль' }))
    expect(within(await screen.findByRole('listbox')).getByRole('option', { name: /Ассистент.*помогает своим врачам/ })).toBeInTheDocument()
    await user.keyboard('{Escape}')
    await choose(within(form).getByRole('combobox', { name: 'Роль' }), choice)
    await user.click(within(form).getByRole('button', { name: 'Позже' }))
    if (choice === 'ASSISTANT') {
      // Без врачей — «Добавить» недоступно, запрос не уходит
      expect(within(form).getByRole('button', { name: 'Добавить' })).toBeDisabled()
      await user.click(within(form).getByRole('checkbox', { name: 'Айгерим Садыкова' }))
    }
    await user.click(within(form).getByRole('button', { name: 'Добавить' }))
    await waitForSlow(() => expect(screen.queryByRole('form', { name: 'Добавить сотрудника' })).not.toBeInTheDocument())
  }
  expect(sent).toEqual(cases.map(([, body]) => ({ fullName: 'Тест', login: 'LATER', ...body })))
})

test('персонал: роли рядом, «Telegram привязан» и «ждём входа»; карточка приглашения — новая ссылка и отмена; фильтр по роли', async () => {
  let invites: Schemas['StaffMembersInviteView'][] = [
    { id: 'aa', fullName: 'Айпери', role: 'RECEPTION', expiresAt: '2099-01-01T06:00:00Z', expired: false },
    { id: 'bb', fullName: 'Опоздавшая', role: 'ADMIN', expiresAt: '2020-01-01T06:00:00Z', expired: true },
  ]
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/doctors/admin', () => HttpResponse.json(doctors)),
    http.get('*/api/members', () => HttpResponse.json([
      { telegramId: 111, fullName: 'Айгерим', role: 'ADMIN', me: true, doctor: true, phoneOnly: false },
    ] satisfies Schemas['StaffMembersMemberView'][])),
    http.get('*/api/members/invites', () => HttpResponse.json(invites)),
    http.post('*/api/members/invites/bb/renew', () => HttpResponse.json({ token: 'fresh' } satisfies Schemas['DoctorInvitesInvite'])),
    http.delete('*/api/members/invites/bb', () => {
      invites = invites.filter((i) => i.id !== 'bb')
      return new HttpResponse(null, { status: 204 })
    }),
  )
  vi.spyOn(window, 'confirm').mockReturnValue(true)
  const user = userEvent.setup()
  renderApp()
  openItem('members')
  const table = await screen.findByRole('table', { name: 'Персонал' })
  // Админ, который и лечит, — одной строкой врача с двумя ролями серым под именем
  expect(table).toHaveTextContent('Врач · руководитель')
  // Шапка списка — «Персонал · N» и «＋ Добавить сотрудника» справа
  expect(screen.getByRole('heading', { name: /Персонал\s*·\s*\d/ })).toBeInTheDocument()
  expect(table).toHaveTextContent('✓ Telegram привязан')
  expect(table).toHaveTextContent('ждём входа · ссылка до 1 янв, 12:00')
  expect(table).toHaveTextContent('ссылка истекла — нужна новая')
  await user.click(within(table).getByRole('button', { name: 'Опоздавшая' }))
  const card = await screen.findByRole('complementary', { name: 'Приглашение' })
  expect(card).toHaveTextContent('Ссылка истекла — нужна новая')
  await user.click(within(card).getByRole('button', { name: 'Новая ссылка' }))
  expect(await within(card).findByRole('link', { name: `${window.location.origin}/invite#staff_fresh` })).toBeInTheDocument()
  expect(card).toHaveTextContent('Отправьте её руководителю')
  await user.click(within(card).getByRole('button', { name: 'Отменить приглашение' }))
  await waitForSlow(() => expect(table).not.toHaveTextContent('Опоздавшая'))
  await user.click(within(screen.getByRole('group', { name: 'Показать роль' })).getByRole('button', { name: /^Регистратура/ }))
  expect(table).toHaveTextContent('Айпери')
  expect(table).not.toHaveTextContent('Айгерим')
  vi.restoreAllMocks()
})

test('карточка сотрудника: регистратор → ассистент с врачами списком «Роль»; часы «как у клиники» строкой-ссылкой', async () => {
  let members: Schemas['StaffMembersMemberView'][] = [
    { telegramId: 501, fullName: 'Айпери', role: 'RECEPTION', me: false, doctor: false, doctorIds: [], phoneOnly: false },
  ]
  const sent: unknown[] = []
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/doctors/admin', () => HttpResponse.json(doctors)),
    http.get('*/api/members', () => HttpResponse.json(members)),
    http.get('*/api/shifts/weekly/:id', () => HttpResponse.json({ telegramId: 501, custom: false, days: [
      { weekday: 'MONDAY', start: '09:00:00', end: '18:00:00' }, { weekday: 'TUESDAY', start: '09:00:00', end: '18:00:00' },
    ] } satisfies Schemas['ShiftServiceWeekly'])),
    http.put('*/api/staff/roles', async ({ request }) => {
      const body = await request.json() as Schemas['StaffControllerRolesRequest']
      sent.push(body)
      members = [{ ...members[0]!, role: body.role, doctorIds: body.doctorIds ?? [] }]
      return new HttpResponse(null, { status: 204 })
    }),
  )
  const user = userEvent.setup()
  renderApp()
  const table = await screen.findByRole('table', { name: 'Персонал' })
  await user.click(await within(table).findByRole('button', { name: 'Айпери' }))
  const card = await screen.findByRole('complementary', { name: 'Сотрудник' })
  expect(await within(card).findByRole('button', { name: /^Часы работы: как у клиники/ })).toBeInTheDocument()
  const roles = within(card).getByRole('form', { name: 'Роли' })
  const field = within(roles).getByRole('combobox', { name: 'Роль' })
  expect(field).toHaveTextContent('Регистратура')
  // У сотрудника без врача «Врач скрыт» в списке нет
  await user.click(field)
  expect(within(await screen.findByRole('listbox')).queryByRole('option', { name: /Врач скрыт/ })).not.toBeInTheDocument()
  await user.keyboard('{Escape}')
  await choose(field, 'ASSISTANT')
  // Ассистенту — хотя бы один врач
  expect(within(roles).getByRole('button', { name: 'Сохранить роль' })).toBeDisabled()
  await user.click(within(roles).getByRole('checkbox', { name: 'Дастан Т.' }))
  await user.click(within(roles).getByRole('button', { name: 'Сохранить роль' }))
  await waitForSlow(() => expect(sent).toEqual([{ telegramId: 501, doctor: false, role: 'ASSISTANT', doctorIds: [2] }]))
  expect(await within(table).findByText('Ассистент')).toBeInTheDocument()
  expect(within(table).getByText(/Помогает: Дастан Т\./)).toBeInTheDocument()
})

test('«Мой профиль» руководителя-врача: без действий над собой; единственный руководитель — роль текстом, есть другой — списком', async () => {
  const self: Schemas['DoctorAdminView'] = { ...doctors[0]!, telegramId: 111 }
  let members: Schemas['StaffMembersMemberView'][] = [{ telegramId: 111, fullName: 'Айгерим', role: 'ADMIN', me: true, doctor: true, phoneOnly: false }]
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/doctors/admin', () => HttpResponse.json([self, doctors[1]!])),
    http.get('*/api/members', () => HttpResponse.json(members)),
    http.get('*/api/doctors/:id/hours', () => HttpResponse.json({ custom: false, days: [] } satisfies Schemas['DoctorHoursView'])),
  )
  window.location.hash = '/settings/profile'
  const { unmount } = renderApp()
  let panel = await screen.findByRole('complementary', { name: 'Врач' })
  let roles = await within(panel).findByRole('region', { name: 'Роли' })
  await waitForSlow(() => expect(roles).toHaveTextContent('Вы единственный руководитель клиники'))
  expect(roles).toHaveTextContent('Руководитель и врач')
  expect(within(roles).queryByRole('combobox')).not.toBeInTheDocument()
  // «Вход» — от первого лица, без ссылки-приглашения самой себе
  const access = within(panel).getByRole('region', { name: 'Вход' })
  expect(access).toHaveTextContent('✓ Ваш Telegram подключён')
  expect(access).not.toHaveTextContent('Врач сменил аккаунт')
  expect(within(access).queryByRole('button', { name: /ссылка-приглашение|Пригласить/ })).not.toBeInTheDocument()
  expect(await within(within(panel).getByRole('region', { name: 'Работа' })).findByRole('button', { name: /^Часы работы:/ })).toBeInTheDocument()
  unmount()

  members = [...members, { telegramId: 222, fullName: 'Бермет', role: 'ADMIN', me: false, doctor: false, phoneOnly: false }]
  renderApp()
  panel = await screen.findByRole('complementary', { name: 'Врач' })
  roles = await within(panel).findByRole('region', { name: 'Роли' })
  expect(await within(roles).findByRole('combobox', { name: 'Роль' })).toHaveTextContent('Руководитель и врач')
})

test('врач (не админ): в «Персонале» только врачи; своя строка открывает «Мой профиль», там правит профиль', async () => {
  let profile: unknown = null
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json({ ...me, admin: false })),
    http.get('*/api/doctors/:id/hours', () => HttpResponse.json({ custom: false, days: [] } satisfies Schemas['DoctorHoursView'])),
    http.put('*/api/doctors/:id/profile', async ({ request }) => {
      profile = await request.json()
      return HttpResponse.json(doctors[0])
    }),
  )
  const user = userEvent.setup()
  renderApp()
  const table = await screen.findByRole('table', { name: 'Персонал' })
  expect(within(table).queryByRole('button', { name: 'Дастан Т.' })).not.toBeInTheDocument()
  await user.click(within(table).getByRole('button', { name: 'Айгерим Садыкова' }))
  // Своя строка — это «Мой профиль» (одно место для своего профиля, а не вторая карточка в «Персонале»)
  expect(await screen.findByRole('heading', { name: 'Мой профиль' })).toBeInTheDocument()
  const panel = await screen.findByRole('complementary', { name: 'Врач' })
  expect(within(panel).queryByRole('textbox', { name: /Telegram id/ })).not.toBeInTheDocument()
  for (const name of ['Для пациентов', 'Работа', 'Вход']) {
    expect(within(panel).getByRole('region', { name })).toBeInTheDocument()
  }
  // Без правок «Сохранить» нет — нечего сохранять
  expect(within(panel).queryByRole('button', { name: 'Сохранить' })).not.toBeInTheDocument()
  await user.type(within(panel).getByRole('textbox', { name: /Кратко/ }), 'терапевт')
  await user.click(within(panel).getByRole('button', { name: 'Сохранить' }))
  expect(await within(panel).findByText('Профиль врача сохранён')).toBeInTheDocument()
  expect(profile).toEqual({ fullName: 'Айгерим Садыкова', about: 'терапевт' })
})

test('карточка врача: «Услуги врача» — все или только отмеченные', async () => {
  const sent: Schemas['DoctorServicesControllerRequest'][] = []
  let who: Schemas['BookingViewsMe'] = me
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(who)),
    http.get('*/api/doctors/admin', () => HttpResponse.json(doctors)),
    http.get('*/api/doctors/:id/hours', () => HttpResponse.json({ custom: false, days: [] } satisfies Schemas['DoctorHoursView'])),
    http.get('*/api/service-types', () => HttpResponse.json([
      { id: 5, name: 'Лечение кариеса', durationMinutes: 60, category: 'Терапия', active: true },
      { id: 6, name: 'Удаление зуба', durationMinutes: 45, category: 'Хирургия', active: true },
      { id: 7, name: 'Старая услуга', durationMinutes: 30, active: false },
    ] satisfies Schemas['ServiceTypeView'][])),
    http.put('*/api/doctors/:id/service-types', async ({ request, params }) => {
      const body = await request.json() as Schemas['DoctorServicesControllerRequest']
      sent.push(body)
      const ids = body.serviceTypeIds ?? []
      who = { ...me, doctorServices: ids.length ? [{ doctorId: Number(params.id), serviceTypeIds: ids }] : [] }
      return HttpResponse.json({ doctorId: Number(params.id), serviceTypeIds: ids } satisfies Schemas['DoctorServicesView'])
    }),
  )
  const user = userEvent.setup()
  renderApp()
  await user.click(within(await screen.findByRole('table', { name: 'Персонал' })).getByRole('button', { name: 'Дастан Т.' }))
  const box = within(await screen.findByRole('complementary', { name: 'Врач' })).getByRole('region', { name: 'Услуги врача' })
  expect(within(box).getByRole('button', { name: 'Все услуги клиники' })).toHaveAttribute('aria-pressed', 'true')

  await user.click(within(box).getByRole('button', { name: 'Только выбранные' }))
  // Скрытые услуги не предлагаем
  expect(await within(box).findByRole('checkbox', { name: 'Лечение кариеса' })).toBeInTheDocument()
  expect(within(box).queryByRole('checkbox', { name: 'Старая услуга' })).not.toBeInTheDocument()
  await user.click(within(box).getByRole('button', { name: 'Сохранить услуги' }))
  expect(within(box).getByRole('alert')).toHaveTextContent('Отметьте хотя бы одну услугу')
  await user.click(within(box).getByRole('checkbox', { name: 'Удаление зуба' }))
  await user.click(within(box).getByRole('button', { name: 'Сохранить услуги' }))
  expect(await within(box).findByText('Услуги врача сохранены')).toBeInTheDocument()

  await user.click(within(box).getByRole('button', { name: 'Все услуги клиники' }))
  await user.click(within(box).getByRole('button', { name: 'Сохранить услуги' }))
  await waitForSlow(() => expect(sent).toEqual([{ serviceTypeIds: [6] }, { serviceTypeIds: [] }]))
})

test('регистратура открывает врача ради часов — «Услуги врача» не видит', async () => {
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json({ ...me, admin: false, reception: true, doctorId: undefined })),
    http.get('*/api/doctors/:id/hours', () => HttpResponse.json({ custom: false, days: [] } satisfies Schemas['DoctorHoursView'])),
  )
  const user = userEvent.setup()
  renderApp()
  await user.click(within(await screen.findByRole('table', { name: 'Персонал' })).getByRole('button', { name: 'Дастан Т.' }))
  const panel = await screen.findByRole('complementary', { name: 'Врач' })
  expect(await within(panel).findByRole('button', { name: /^Часы работы: как у клиники/ })).toBeInTheDocument()
  expect(within(panel).queryByRole('region', { name: 'Услуги врача' })).not.toBeInTheDocument()
})

test('карточка врача без Telegram: привязать номер для входа по SMS; дальше — «входит по номеру»', async () => {
  let bound: unknown = null
  let list: Schemas['DoctorAdminView'][] = doctors
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/doctors/admin', () => HttpResponse.json(list)),
    http.get('*/api/doctors/:id/hours', () => HttpResponse.json({ custom: false, days: [] } satisfies Schemas['DoctorHoursView'])),
    http.post('*/api/doctors/:id/phone', async ({ request }) => {
      bound = await request.json()
      list = [doctors[0]!, { ...doctors[1]!, telegramId: -1000000000000002, phone: '+996700000022', phoneOnly: true }]
      return new HttpResponse(null, { status: 204 })
    }),
  )
  const user = userEvent.setup()
  renderApp()
  const table = await screen.findByRole('table', { name: 'Персонал' })
  await user.click(within(table).getByRole('button', { name: 'Дастан Т.' }))
  const panel = await screen.findByRole('complementary', { name: 'Врач' })
  await user.click(within(panel).getByRole('button', { name: 'Нет Telegram? Вход по номеру телефона' }))
  await user.type(within(panel).getByRole('textbox', { name: 'Номер телефона врача' }), '0700000022')
  await user.click(within(panel).getByRole('button', { name: 'Привязать номер' }))
  expect(await within(panel).findByText('+996 700 000 022')).toBeInTheDocument()
  expect(panel).toHaveTextContent('Без Telegram это единственный вход')
  // Номер без Telegram — только сменить, «Убрать» нет
  expect(within(panel).getByRole('button', { name: 'Изменить' })).toBeInTheDocument()
  expect(within(panel).queryByRole('button', { name: 'Убрать номер' })).not.toBeInTheDocument()
  expect(bound).toEqual({ phone: '0700000022' })
  expect(within(panel).queryByRole('textbox', { name: /Telegram id/ })).not.toBeInTheDocument()
  expect(panel).toHaveTextContent('✓ Входит по номеру (без Telegram)')
  expect(table).toHaveTextContent('✓ по номеру')
  expect(table).toHaveTextContent('+996 700 000 022')
})

test('карточка сотрудника по номеру: телефон меняет руководитель, временный пароль; с Telegram — номер только показать', async () => {
  const puts: unknown[] = []
  const temps: unknown[] = []
  let members: Schemas['StaffMembersMemberView'][] = [
    { telegramId: 111, fullName: 'Айгерим', role: 'ADMIN', me: true, doctor: true, phoneOnly: false },
    { telegramId: 5001, fullName: 'Бермет', role: 'RECEPTION', doctor: false, phoneOnly: false, phone: '+996700000041', me: false },
    { telegramId: -1000000000000001, fullName: 'Нурия', role: 'RECEPTION', doctor: false, phoneOnly: true, phone: '+996700000011', me: false },
    // Место регистратора из другого филиала (ADR 0021 бэкенда): вход общий
    { telegramId: -3000000000000007, fullName: 'Жибек', role: 'RECEPTION', doctor: false, phoneOnly: true, me: false },
  ]
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/doctors/admin', () => HttpResponse.json(doctors)),
    http.get('*/api/members', () => HttpResponse.json(members)),
    http.get('*/api/shifts/weekly/:id', ({ params }) => HttpResponse.json({ telegramId: Number(params.id), custom: false, days: [] } satisfies Schemas['ShiftServiceWeekly'])),
    http.put('*/api/members/:id/phone', async ({ request, params }) => {
      const body = await request.json() as Schemas['StaffMembersControllerPhoneChange']
      puts.push({ id: String(params.id), ...body })
      if (body.phone === '+996700000041') {
        return HttpResponse.json({ status: 409, code: 'phone-taken', detail: 'Этот номер уже у другого сотрудника' }, { status: 409 })
      }
      members = members.map((m) => (m.telegramId === -1000000000000001 ? { ...m, phone: '+996700000012' } : m))
      return HttpResponse.json({ phone: '+996700000012', phoneOnly: true } satisfies Schemas['StaffPhonesPhoneView'])
    }),
    http.put('*/api/members/:id/temporary-password', async ({ request }) => {
      const body = await request.json() as Schemas['PasswordControllerTemporaryPassword']
      temps.push(body)
      if (body.username === 'reg.desk') {
        return HttpResponse.json({ status: 409, code: 'username-taken', detail: 'Этот логин уже занят — придумайте другой' }, { status: 409 })
      }
      return new HttpResponse(null, { status: 204 })
    }),
  )
  const user = userEvent.setup()
  renderApp()
  openItem('members')
  const table = await screen.findByRole('table', { name: 'Персонал' })
  expect(table).toHaveTextContent('✓ по номеру')
  expect(table).toHaveTextContent('+996 700 000 041')

  await user.click(within(table).getByRole('button', { name: 'Бермет' }))
  let card = await screen.findByRole('complementary', { name: 'Сотрудник' })
  await userEvent.click(within(card).getByRole('button', { name: 'Подсказка: Телефон' }))
  expect(card).toHaveTextContent('Номер для входа сотрудник указывает сам')
  expect(within(card).queryByRole('button', { name: 'Изменить' })).not.toBeInTheDocument()
  expect(within(card).queryByRole('button', { name: 'Логин и пароль' })).not.toBeInTheDocument()

  // Работает и в другой клинике одним входом: номер, Telegram и пароль руководитель этой клиники не меняет
  await user.click(within(table).getByRole('button', { name: 'Жибек' }))
  card = await screen.findByRole('complementary', { name: 'Сотрудник' })
  await waitForSlow(() => expect(card).toHaveTextContent('✓ Входит своим входом Tish (работает и в другой клинике)'))
  expect(within(card).queryByRole('button', { name: 'Логин и пароль' })).not.toBeInTheDocument()

  await user.click(within(table).getByRole('button', { name: 'Нурия' }))
  card = await screen.findByRole('complementary', { name: 'Сотрудник' })
  await waitForSlow(() => expect(card).toHaveTextContent('Нурия'))
  expect(card).toHaveTextContent('✓ Входит по номеру (без Telegram)')
  // «Логин и пароль» коллеге без Telegram: логин занят — текст сервера; пароль короче 7 — подсказка до отправки
  await user.click(within(card).getByRole('button', { name: 'Логин и пароль' }))
  const login = within(card).getByRole('form', { name: 'Логин и пароль: Нурия' })
  await user.type(within(login).getByRole('textbox', { name: 'Логин (необязательно)' }), 'reg.desk')
  await user.type(within(login).getByLabelText('Временный пароль'), 'врем-1')
  await user.click(within(login).getByRole('button', { name: 'Задать' }))
  expect(await within(login).findByRole('alert')).toHaveTextContent('Пароль — не короче 7 символов')
  expect(temps).toEqual([])
  await user.type(within(login).getByLabelText('Временный пароль'), '23')
  await user.click(within(login).getByRole('button', { name: 'Задать' }))
  expect(await within(login).findByRole('alert')).toHaveTextContent('Этот логин уже занят — придумайте другой')
  await user.clear(within(login).getByRole('textbox', { name: 'Логин (необязательно)' }))
  await user.type(within(login).getByRole('textbox', { name: 'Логин (необязательно)' }), 'Nuria')
  await user.click(within(login).getByRole('button', { name: 'Задать' }))
  expect(await screen.findByText(/Логин «nuria» и временный пароль для «Нурия» заданы/)).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Понятно' }))
  expect(temps.at(-1)).toEqual({ password: 'врем-123', username: 'Nuria' })
  await user.click(within(card).getByRole('button', { name: 'Изменить' }))
  const form = within(card).getByRole('form', { name: 'Телефон: Нурия' })
  await user.clear(within(form).getByRole('textbox', { name: 'Телефон' }))
  await user.type(within(form).getByRole('textbox', { name: 'Телефон' }), '700000041')
  await user.click(within(form).getByRole('button', { name: 'Сохранить' }))
  expect(await within(form).findByRole('alert')).toHaveTextContent('Этот номер уже у другого сотрудника')
  await user.clear(within(form).getByRole('textbox', { name: 'Телефон' }))
  await user.type(within(form).getByRole('textbox', { name: 'Телефон' }), '700000012')
  await user.click(within(form).getByRole('button', { name: 'Сохранить' }))
  expect(await within(table).findByText('+996 700 000 012')).toBeInTheDocument()
  expect(puts).toEqual([{ id: '-1000000000000001', phone: '+996700000041' }, { id: '-1000000000000001', phone: '+996700000012' }])
})

test('«Персонал»: вся строка открывает карточку — человека и приглашения; чужой врач у не-админа — обычная строка', async () => {
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/doctors/admin', () => HttpResponse.json(doctors)),
    http.get('*/api/members/invites', () => HttpResponse.json([
      { id: 'aa', fullName: 'Айпери', role: 'RECEPTION', expiresAt: '2099-01-01T06:00:00Z', expired: false },
    ] satisfies Schemas['StaffMembersInviteView'][])),
  )
  const user = userEvent.setup()
  const view = renderApp()
  openItem('members')
  const table = await screen.findByRole('table', { name: 'Персонал' })
  const invite = within(table).getByText(/ждём входа · ссылка до/).closest('tr')!
  expect(invite).toHaveClass('clickable', 'inactive')
  await user.click(within(invite).getByText(/ждём входа · ссылка до/))
  expect(await screen.findByRole('complementary', { name: 'Приглашение' })).toBeInTheDocument()
  expect(invite).toHaveClass('active')
  view.unmount()

  server.use(http.get('*/api/patient/me', () => HttpResponse.json({ ...me, admin: false })))
  renderApp()
  const own = await screen.findByRole('table', { name: 'Персонал' })
  const other = within(own).getByText('Дастан Т.').closest('tr')!
  expect(other).not.toHaveClass('clickable')
  expect(within(own).getByRole('button', { name: 'Айгерим Садыкова' }).closest('tr')).toHaveClass('clickable')
})

test('персонал: пусто — «Персонала пока нет» с «＋ Добавить сотрудника»; ошибка загрузки — текст ошибки, а не «пусто»', async () => {
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json({ ...me, doctors: [] })),
    http.get('*/api/doctors/admin', () => HttpResponse.json([])),
    http.get('*/api/members', () => HttpResponse.json([])),
    http.get('*/api/members/invites', () => HttpResponse.json([])),
  )
  const user = userEvent.setup()
  const view = renderApp()
  expect(await screen.findByText('Персонала пока нет')).toBeInTheDocument()
  // Пустой список — без фильтра «Все · 0»
  expect(screen.queryByRole('group', { name: 'Показать роль' })).not.toBeInTheDocument()
  await user.click(screen.getAllByRole('button', { name: '＋ Добавить сотрудника' })[0]!)
  expect(await screen.findByRole('complementary', { name: 'Новый сотрудник' })).toBeInTheDocument()
  view.unmount()

  server.use(http.get('*/api/members', () => HttpResponse.json({ status: 500, title: 'Сервер недоступен' }, { status: 500 })))
  renderApp()
  expect(await screen.findByRole('alert')).toHaveTextContent('Не загрузился персонал')
  expect(screen.queryByText('Персонала пока нет')).not.toBeInTheDocument()
})

test('«+ Добавить сотрудника»: врачу сразу кресло — новое «Кресло 2» или общее с коллегой', async () => {
  const chairs: Schemas['ChairOverview'][] = [{ id: 1, name: 'Кресло 1', doctorIds: [1], overlaps: [], mode: 'STRICT' }]
  const created: string[] = []
  const assigned: { doctor: string; chairId?: number }[] = []
  let nextDoctor = 20
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/doctors/admin', () => HttpResponse.json(doctors)),
    http.get('*/api/doctors/:id/hours', () => HttpResponse.json({ custom: false, days: [] } satisfies Schemas['DoctorHoursView'])),
    http.get('*/api/chairs', () => HttpResponse.json(chairs)),
    http.post('*/api/staff', () => HttpResponse.json({ doctorId: nextDoctor++, summary: 'врача' } satisfies Schemas['StaffRolesAdded'], { status: 201 })),
    http.post('*/api/chairs', async ({ request }) => {
      const body = await request.json() as { name: string }
      created.push(body.name)
      return HttpResponse.json({ id: 2, name: body.name } satisfies Schemas['ChairsChair'], { status: 201 })
    }),
    http.put('*/api/doctors/:id/chair', async ({ params, request }) => {
      assigned.push({ doctor: String(params.id), ...(await request.json() as { chairId?: number }) })
      return HttpResponse.json(chairs)
    }),
  )
  const user = userEvent.setup()
  renderApp()
  await screen.findByRole('table', { name: 'Персонал' })

  // По умолчанию — новое кресло с готовым названием
  await user.click(screen.getByRole('button', { name: '＋ Добавить сотрудника' }))
  let form = await screen.findByRole('form', { name: 'Добавить сотрудника' })
  await user.type(within(form).getByRole('textbox', { name: /Имя/ }), 'Бакыт')
  await user.click(within(form).getByRole('button', { name: 'Позже' }))
  expect(await within(form).findByRole('textbox', { name: 'Название кресла' })).toHaveAttribute('placeholder', 'Кресло 2')
  await user.click(within(form).getByRole('button', { name: 'Добавить' }))
  await waitForSlow(() => expect(assigned).toEqual([{ doctor: '20', chairId: 2 }]))
  expect(created).toEqual(['Кресло 2'])

  // Общее кресло с коллегой — без создания нового
  await user.click(screen.getByRole('button', { name: '＋ Добавить сотрудника' }))
  form = await screen.findByRole('form', { name: 'Добавить сотрудника' })
  await user.type(within(form).getByRole('textbox', { name: /Имя/ }), 'Айпери')
  await user.click(within(form).getByRole('button', { name: 'Позже' }))
  await choose(within(form).getByRole('combobox', { name: 'Кресло' }), '1')
  expect(form).toHaveTextContent('Общее кресло')
  await user.click(within(form).getByRole('button', { name: 'Добавить' }))
  await waitForSlow(() => expect(assigned).toContainEqual({ doctor: '21', chairId: 1 }))
  expect(created).toHaveLength(1)
})
