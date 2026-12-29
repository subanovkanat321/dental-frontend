import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { addDays, todayIn } from '../lib/time'
import { me, renderApp } from '../test/fixtures'
import { server } from '../test/server'

/**
 * Карточка пациента после UX-аудита 2026-11-20 (пакет 5): без плиток «Визитов / Следующий», одно пустое состояние у
 * нового, ⚠ аллергия пилюлей в шапке, «Медкарта» без заглушки, шапка ребёнка без «· 7 лет» в начале, редкое — в «⋯».
 * Пациенты вымышленные.
 */

type Card = Schemas['PatientCard']

function backend(card: Card, who: Schemas['BookingViewsMe'] = me, extra: Parameters<typeof server.use> = []) {
  const id = card.patient!.id
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(who)),
    http.get('*/api/patients/recent', () => HttpResponse.json([{ id, fullName: card.patient!.fullName, phone: card.patient!.phone, telegram: false }])),
    http.get('*/api/appointments', () => HttpResponse.json([])),
    http.get(`*/api/appointments/by-patient/${id}`, () => HttpResponse.json(card)),
    http.get(`*/api/patients/${id}/notes`, () => HttpResponse.json([])),
    http.get('*/api/patients/:id/plan/status', () => HttpResponse.json({ done: 0, total: 0, manualAgreed: false } satisfies Schemas['PlanStatesProgress'])),
    ...extra,
  )
}

beforeEach(() => {
  window.location.hash = '/patients'
})
afterEach(() => {
  window.location.hash = ''
})

const openCard = async (name: string) => {
  await userEvent.click(await screen.findByRole('button', { name }))
  return screen.findByRole('complementary', { name: 'Карточка пациента' })
}

test('новый пациент: одно пустое состояние «Приёмов в клинике ещё не было» и «Пригласить в бот», без плиток и пустых разделов', async () => {
  backend({ patient: { id: 3, fullName: 'Нурлан К.', phone: '996777555666', telegram: false }, done: 0, noShow: 0, cancelled: 0, metrics: { visits: 0, counted: 0, oftenCancels: false }, access: { medical: true, money: true }, upcoming: [], past: [] })
  renderApp()
  const panel = await openCard('Нурлан К.')
  expect(await within(panel).findByText('Приёмов в клинике ещё не было')).toBeInTheDocument()
  expect(within(panel).getByRole('button', { name: '📲 Пригласить в бот' })).toBeInTheDocument()
  for (const gone of ['Визитов', 'Следующий', 'не записан', 'Нет будущих записей', 'Визитов ещё не было', 'Предстоящие']) {
    expect(panel).not.toHaveTextContent(gone)
  }
})

test('ребёнок без своего номера: шапка «Ребёнок, 7 лет · без бота — WhatsApp», без «· 7 лет» в начале и без второго возраста', async () => {
  const birth = `${Number(todayIn().slice(0, 4)) - 7}-01-15`
  backend({
    patient: { id: 4, fullName: 'Алия Тестова', birthDate: birth, telegram: false, guardian: { fullName: 'Гульнара Тестова', relation: 'MOTHER', phone: '996777222333' } },
    done: 1, noShow: 0, cancelled: 0, metrics: { visits: 0, counted: 0, oftenCancels: false }, access: { medical: true, money: true }, upcoming: [], past: [],
  })
  renderApp()
  const panel = await openCard('Алия Тестова')
  const head = panel.querySelector('.panel-head')!
  const line = head.querySelector('.hint')!
  expect(line.textContent).toBe('без бота — WhatsApp')
  expect(head).toHaveTextContent('Ребёнок, 7 лет')
  expect(head.textContent!.match(/7 лет/g)).toHaveLength(1)
  expect(head).toHaveTextContent('Представитель: мама, Гульнара Тестова, +996 777 222 333')
})

test('дата рождения у давнего пациента: «＋ Дата рождения» в карточке — вписали, сервер получил только её', async () => {
  const patient = { id: 5, fullName: 'Нурлан К.', phone: '996777555666', telegram: false }
  const card = { patient, done: 1, noShow: 0, cancelled: 0, metrics: { visits: 0, counted: 0, oftenCancels: false }, access: { medical: true, money: true }, upcoming: [], past: [] } satisfies Card
  let sent: unknown
  backend(card, me, [http.put('*/api/patients/5/birth-date', async ({ request }) => {
    sent = await request.json()
    const saved = { ...patient, birthDate: '1988-05-12' }
    server.use(http.get('*/api/appointments/by-patient/5', () => HttpResponse.json({ ...card, patient: saved } satisfies Card)))
    return HttpResponse.json(saved)
  })])
  renderApp()
  const panel = await openCard('Нурлан К.')
  await userEvent.click(await within(panel).findByRole('button', { name: '＋ Дата рождения' }))
  // Курсор уже в поле: цифры подряд, после последней — «Сохранить»; недописанную сохранить нельзя
  const birth = within(panel).getByRole('textbox', { name: 'Дата рождения' })
  expect(birth).toHaveFocus()
  const saveButton = within(panel).getByRole('button', { name: 'Сохранить' })
  await userEvent.keyboard('1205')
  expect(saveButton).toBeDisabled()
  await userEvent.keyboard('1988')
  expect(birth).toHaveValue('12.05.1988')
  expect(saveButton).toHaveFocus()
  await userEvent.keyboard('{Enter}')
  expect(await within(panel).findByRole('button', { name: 'Изменить дату рождения' })).toBeInTheDocument()
  expect(panel).toHaveTextContent('12 мая 1988')
  expect(sent).toEqual({ birthDate: '1988-05-12' })
})

test('аллергия — пилюлей в шапке (как в карточке приёма); «Медкарта» сразу открывает медкарту; «Предстоящие» и «Прошлые визиты»', async () => {
  const anamnesis: Schemas['AnamnesisView'] = {
    items: [{ questionId: 1, code: 'ALLERGY', section: 'QUESTION', kind: 'CHECK_TEXT', title: 'Есть аллергия?', label: 'Аллергия', alert: true, yes: true, text: 'лидокаин' }],
  }
  const start = new Date(`${addDays(todayIn(), -10)}T10:00:00+06:00`).toISOString()
  backend({
    patient: { id: 2, fullName: 'Айгуль Т.', phone: '996700333444', telegram: true }, done: 1, noShow: 0, cancelled: 0, metrics: { visits: 0, counted: 0, oftenCancels: false }, access: { medical: true, money: true }, upcoming: [],
    past: [{ id: 50, doctorId: 1, startAt: start, endAt: start, status: 'DONE', version: 0, source: 'DOCTOR', debtSom: 0, firstVisit: false, chairManual: false, lockedForDoctors: false,
      patient: { id: 2, fullName: 'Айгуль Т.', telegram: true } }],
  }, me, [
    http.get('*/api/patients/2/anamnesis', () => HttpResponse.json(anamnesis)),
    http.get('*/api/patients/2/teeth', () => HttpResponse.json([])),
  ])
  renderApp()
  const panel = await openCard('Айгуль Т.')
  const pill = await within(panel).findByRole('button', { name: /^Важно перед лечением: Аллергия: лидокаин/ })
  expect(pill).toHaveClass('med-pill', 'danger')
  expect(pill.closest('.panel-head')).not.toBeNull()
  // Плашки с полоской слева больше нет — только пилюля (раскрыть — список)
  expect(within(panel).queryByRole('note', { name: 'Важно перед лечением' })).toBeNull()
  expect(within(panel).getByRole('heading', { name: 'Предстоящие' })).toBeInTheDocument()
  expect(panel).toHaveTextContent('Не записан')
  expect(within(panel).getByRole('heading', { name: 'Прошлые визиты' })).toBeInTheDocument()
  // Одно нажатие — и медкарта во всю ширину, без вкладки-заглушки с кнопкой
  await userEvent.click(within(panel).getByRole('tab', { name: 'Медкарта' }))
  expect(await screen.findByRole('heading', { name: 'Карта зубов' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Открыть медкарту' })).toBeNull()
})

test('«⋯» шапки: задача и лаборатория; регистратуре — без «Заказа в лабораторию»; строки ссылок под сводкой нет', async () => {
  backend({ patient: { id: 3, fullName: 'Нурлан К.', phone: '996777555666', telegram: false }, done: 0, noShow: 0, cancelled: 0, metrics: { visits: 0, counted: 0, oftenCancels: false }, access: { medical: true, money: true }, upcoming: [], past: [] },
    { ...me, admin: false, reception: true, doctorId: undefined })
  const user = userEvent.setup()
  renderApp()
  const panel = await openCard('Нурлан К.')
  await within(panel).findByText('Приёмов в клинике ещё не было')
  expect(within(panel).queryByRole('button', { name: '＋ Задача' })).toBeNull()
  await user.click(within(panel).getByRole('button', { name: 'Ещё действия' }))
  const menu = within(panel).getByRole('menu', { name: 'Ещё действия' })
  // Сверху — чьё меню; пункты — значок, подпись и подсказка (единый вид меню действий)
  expect(within(menu).getByText('Нурлан К.')).toHaveClass('menu-title')
  expect(within(menu).getAllByRole('menuitem').map((i) => i.querySelector('.menu-label')?.textContent)).toEqual(['Новая задача', 'Ссылка «Приведи друга»', 'Оформить договор', 'Документы пациенту'])
  for (const i of within(menu).getAllByRole('menuitem')) expect(i.querySelector('svg.menu-ico')).toHaveAttribute('aria-hidden', 'true')
})

test('P2: номер в шапке — «Связаться ▾», рядом с «＋ Записать» — значок 📞; «Прочее»: лист ожидания с подписью', async () => {
  backend({ patient: { id: 4, fullName: 'Нурлан К.', phone: '996777555666', telegram: false }, done: 0, noShow: 0, cancelled: 0, metrics: { visits: 0, counted: 0, oftenCancels: false }, access: { medical: true, money: true }, upcoming: [], past: [] },
    me, [http.get('*/api/waitlist', () => HttpResponse.json([])), http.get('*/api/patients/:id/family', () => new HttpResponse(null, { status: 204 }))])
  renderApp()
  const panel = await openCard('Нурлан К.')
  await userEvent.click(within(panel).getByRole('button', { name: 'Связаться: +996 777 555 666' }))
  expect(await screen.findByRole('menuitem', { name: /Позвонить/ })).toBeInTheDocument()
  await userEvent.keyboard('{Escape}')
  // Кнопка рядом с «＋ Записать» — значок, но имя для скринридера то же
  expect(within(panel).getByRole('button', { name: 'Связаться' })).toHaveTextContent('📞')
  await userEvent.click(within(panel).getByRole('tab', { name: 'Прочее' }))
  const waitlist = await within(panel).findByRole('region', { name: 'Лист ожидания' })
  expect(within(waitlist).getByRole('heading', { name: 'Лист ожидания' })).toBeInTheDocument()
  expect(waitlist).toHaveTextContent('освободится время')
})

test('«Прочее»: «Приведи друга» и «Договор» — без предупреждения React о двух детях с одним key (QA 2026-11-25)', async () => {
  backend({ patient: { id: 3, fullName: 'Нурлан К.', phone: '996777555666', telegram: false }, done: 0, noShow: 0, cancelled: 0, metrics: { visits: 0, counted: 0, oftenCancels: false }, access: { medical: true, money: true }, upcoming: [], past: [] })
  const errors = vi.spyOn(console, 'error')
  renderApp()
  const panel = await openCard('Нурлан К.')
  await userEvent.click(within(panel).getByRole('tab', { name: 'Прочее' }))
  expect(await within(panel).findByText(/Приведи друга/)).toBeInTheDocument()
  expect(errors.mock.calls.filter((c) => String(c[0]).includes('same key'))).toEqual([])
  errors.mockRestore()
})

test('чужой пациент врача (access.medical = false): анкету, план, заметки и долги прежней программы не просим, медкарта — замком без 403', async () => {
  const asked: string[] = []
  const doctor = { ...me, admin: false, doctorId: 2 } satisfies Schemas['BookingViewsMe']
  const track = (path: string) => http.get(path, ({ request }) => {
    asked.push(new URL(request.url).pathname)
    return HttpResponse.json({ type: 'about:blank', status: 403, title: 'Forbidden', detail: 'нет' }, { status: 403 })
  })
  backend({ patient: { id: 8, fullName: 'Бакыт Вымышленный', phone: '996700000088', telegram: false }, done: 1, noShow: 0, cancelled: 0, metrics: { visits: 0, counted: 0, oftenCancels: false },
    access: { medical: false, money: false }, upcoming: [], past: [] }, doctor, [
    track('*/api/patients/8/anamnesis'), track('*/api/patients/8/notes'), track('*/api/patients/8/plan/status'),
    track('*/api/patients/8/teeth'), track('*/api/opening-debts'),
  ])
  renderApp()
  const panel = await openCard('Бакыт Вымышленный')
  expect(within(panel).getByRole('heading', { name: 'Бакыт Вымышленный' })).toBeInTheDocument()
  await userEvent.click(within(panel).getByRole('tab', { name: 'Медкарта' }))
  expect(await screen.findByText('Карту зубов видят врачи, у которых был приём с этим пациентом, и руководитель')).toBeInTheDocument()
  expect(asked).toEqual([])
})

test('«🎁 Бонусы: X» в шапке — только когда бонусы клиники включены и остаток больше нуля', async () => {
  backend({ patient: { id: 6, fullName: 'Бермет Бонусова', phone: '996777555600', telegram: true }, done: 2, noShow: 0, cancelled: 0, metrics: { visits: 0, counted: 0, oftenCancels: false }, access: { medical: true, money: true }, upcoming: [], past: [] },
    me, [http.get('*/api/patients/6/cashback', () => HttpResponse.json({ enabled: true, balanceSom: 1250, earnPercent: 5, spendPercent: 30, entries: [] } satisfies Schemas['CashbackAccount']))])
  renderApp()
  const panel = await openCard('Бермет Бонусова')
  expect(await within(panel).findByText(/🎁 Бонусы:/)).toHaveTextContent(/🎁 Бонусы: 1\s250 сом · списать до 30 % счёта/)
})

test('бонусы выключены — строки бонусов в шапке нет', async () => {
  backend({ patient: { id: 7, fullName: 'Без Бонусов', phone: '996777555601', telegram: true }, done: 2, noShow: 0, cancelled: 0, metrics: { visits: 0, counted: 0, oftenCancels: false }, access: { medical: true, money: true }, upcoming: [], past: [] })
  renderApp()
  const panel = await openCard('Без Бонусов')
  await within(panel).findByText(/в боте/)
  expect(panel).not.toHaveTextContent('🎁 Бонусы')
})

test('строка-метрики: визиты, % отмен и неявок, последний визит и «часто отменяет» — как прислал сервер', async () => {
  backend({ patient: { id: 9, fullName: 'Эрмек Вымышленный', phone: '996700000099', telegram: false }, done: 2, noShow: 1, cancelled: 1,
    metrics: { visits: 2, counted: 4, missedPercent: 50, lastVisitAt: '2026-11-12T04:00:00Z', oftenCancels: true },
    access: { medical: true, money: true }, upcoming: [], past: [] })
  renderApp()
  const panel = await openCard('Эрмек Вымышленный')
  const line = await within(panel).findByLabelText('Визиты пациента')
  expect(line).toHaveTextContent('2 визита · отмены и неявки 50% · последний визит 12 нояб 2026')
  expect(within(line).getByText('часто отменяет')).toBeInTheDocument()
})

test('строка-метрики без значка, когда отменяет редко', async () => {
  backend({ patient: { id: 10, fullName: 'Жылдыз Вымышленная', phone: '996700000010', telegram: false }, done: 5, noShow: 0, cancelled: 1,
    metrics: { visits: 5, counted: 6, missedPercent: 17, lastVisitAt: '2026-11-12T04:00:00Z', oftenCancels: false },
    access: { medical: true, money: true }, upcoming: [], past: [] })
  renderApp()
  const panel = await openCard('Жылдыз Вымышленная')
  const line = await within(panel).findByLabelText('Визиты пациента')
  expect(line).toHaveTextContent('5 визитов · отмены и неявки 17%')
  expect(within(line).queryByText('часто отменяет')).toBeNull()
})

test('«Прошлые визиты»: что сделали по зубам — в строке приёма; отмены и неявки свёрнуты под ссылку', async () => {
  const at = (days: number) => new Date(`${addDays(todayIn(), -days)}T10:00:00+06:00`).toISOString()
  const visit = (id: number, days: number, status: Schemas['AppointmentView']['status']) => ({
    id, doctorId: 1, startAt: at(days), endAt: at(days), status, version: 0, source: 'DOCTOR' as const, debtSom: 0, firstVisit: false,
    chairManual: false, lockedForDoctors: false, patient: { id: 12, fullName: 'Бакыт Вымышленный', telegram: true } })
  backend({
    patient: { id: 12, fullName: 'Бакыт Вымышленный', phone: '996700000012', telegram: true }, done: 1, noShow: 0, cancelled: 1,
    metrics: { visits: 1, counted: 2, oftenCancels: false }, access: { medical: true, money: true }, upcoming: [],
    past: [visit(61, 3, 'CANCELLED'), visit(60, 10, 'DONE')],
  }, me, [
    http.get('*/api/patients/12/teeth/history', () => HttpResponse.json([
      { appointmentId: 60, startAt: at(10), doctorName: 'Айгерим', teeth: [{ number: 11, state: 'FILLING' }, { number: 21, state: 'FILLING' }] },
    ] satisfies Schemas['VisitTeethView'][])),
  ])
  renderApp()
  const panel = await openCard('Бакыт Вымышленный')
  expect(await within(panel).findByText('🦷 11 · Пломба; 21 · Пломба')).toBeInTheDocument()
  expect(within(panel).queryByText('Отменён')).toBeNull()
  await userEvent.click(within(panel).getByRole('button', { name: 'Показать отмены и неявки (1)' }))
  expect(within(panel).getByText('Отменён')).toBeInTheDocument()
})
