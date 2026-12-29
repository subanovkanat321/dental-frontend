import { QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import type { ReactNode } from 'react'

import type { Schemas } from '../api/client'
import { createQueryClient } from '../api/queryClient'
import { ConfirmHost } from '../layout/Confirm'
import { me, renderApp } from '../test/fixtures'
import { choose } from '../test/select'
import { server } from '../test/server'
import { warmSections } from '../test/wait'
import type { Implant, KnownSize, KnownSystem, Registry, RegistryRow } from './api'
import { applyLabels, newDraft, pickSize, problemsOf, withSize } from './implantDraft'
import { ImplantRegister, type ImplantPick } from './ImplantRegister'
import { PatientImplants } from './PatientImplants'
import { addMonths, healing, implantLine, parseNumber, sizeText, termDate, TERMS, usualTerm } from './text'

type OfPatient = Schemas['ImplantsOfPatient']

// Пациенты и сотрудники вымышленные. «Сейчас» в тестах — 2026-11-11 по Бишкеку (test/now.ts)
const implant = (id: number, tooth: number, extra: Partial<Implant> = {}): Implant => ({
  id, tooth, system: 'Osstem TS III', article: 'TS3S4510S', lot: 'FTS21K118', platform: 'Regular', diameterMm: 4.5, lengthMm: 10, torqueNcm: 35,
  elsewhere: false, placedOn: '2026-10-12', crownFrom: '2027-01-12', crown: '', note: '', doctorId: 2, doctorName: 'Хирургов Болот', createdName: 'Хирургов Болот',
  stage: 'PLACED', crownDue: false, canDelete: false, ...extra,
})
const SYSTEMS: KnownSystem[] = [
  { system: 'Osstem TS III', sizes: [{ diameterMm: 3.5, lengthMm: 10, article: 'TS3M3510S', platform: 'Mini' }, { diameterMm: 4.5, lengthMm: 10, article: 'TS3S4510S', platform: 'Regular' }] },
  { system: 'Straumann BLX', sizes: [] },
]
const ofPatient = (extra: Partial<OfPatient> = {}): OfPatient => ({
  implants: [], unrecorded: [], healingUpperDays: 183, healingLowerDays: 91,
  systems: SYSTEMS, ...extra,
})
const PATIENT = { id: 5, fullName: 'Вымышленная Айгуль', birthDate: '1990-04-12', phone: null }

const SURGEON: Schemas['BookingViewsMe'] = { ...me, doctorId: 2, doctors: [{ id: 2, fullName: 'Хирургов Болот', active: true, telegramLinked: true }], implants: true }

function show(ui: ReactNode) {
  server.use(http.get('*/api/patient/me', () => HttpResponse.json(SURGEON)))
  const client = createQueryClient()
  // Кто вошёл, приложение знает ещё до медкарты
  client.setQueryData(['me'], SURGEON)
  return render(<QueryClientProvider client={client}><ConfirmHost />{ui}</QueryClientProvider>)
}

/** Сервер: импланты пациента и что ему прислали. */
function backend(first: OfPatient) {
  const sent: { method: string; path: string; body: unknown }[] = []
  let now = first
  const answer = (next: (now: OfPatient, body: never) => OfPatient) => async ({ request }: { request: Request }) => {
    const text = await request.text()
    const body = text ? JSON.parse(text) as never : undefined as never
    sent.push({ method: request.method, path: new URL(request.url).pathname.replace(/^.*\/implants/, ''), body })
    now = next(now, body)
    return HttpResponse.json(now)
  }
  const same = (d: OfPatient) => d
  server.use(
    http.get('*/api/patients/5/implants', () => HttpResponse.json(now)),
    http.post('*/api/patients/5/implants', answer((d, body: Schemas['ImplantsNewImplants']) => ({
      ...d, unrecorded: [], implants: [...d.implants, ...(body.implants ?? []).map((n, i) => implant(90 + i, n.tooth!, { system: n.details?.system, lot: n.details?.lot, crownFrom: n.crownFrom, placedOn: body.placedOn }))],
    }))),
    http.put('*/api/patients/5/implants/:id/stages/:stage', answer(same)),
    http.delete('*/api/patients/5/implants/:id/stages/:stage', answer(same)),
    http.delete('*/api/patients/5/implants/:id', answer((d) => ({ ...d, implants: [] }))),
  )
  return sent
}

test('размер, срок и полоса приживления', () => {
  expect([sizeText(4.5, 10), sizeText(4), sizeText(undefined, 11.5), sizeText()]).toEqual(['Ø 4,5 × 10 мм', 'Ø 4 мм', '11,5 мм', ''])
  expect(['4,5', '4.5', ' 10 ', '', 'десять'].map(parseNumber)).toEqual([4.5, 4.5, 10, undefined, Number.NaN])
  expect(implantLine(implant(1, 36))).toBe('Osstem TS III · Ø 4,5 × 10 мм')
  expect(addMonths('2026-08-31', 6)).toBe('2027-02-28')
  expect([usualTerm(91).label, usualTerm(183).label, usualTerm(0).label]).toEqual(['3 месяца', '6 месяцев', 'Сразу'])
  expect(termDate('2026-11-11', TERMS.find((t) => t.key === '6w')!)).toBe('2026-12-23')
  expect(healing(implant(1, 36))).toEqual({ passed: 30, total: 92, left: 62 })
  expect(healing(implant(1, 36, { stage: 'CROWNED' }))).toBeNull()
  expect(healing(implant(1, 36, { crownFrom: '2026-10-12' }))).toBeNull()
})

test('наклейки: сначала имплантам без партии, лишняя — отдельным имплантом без зуба', () => {
  let key = 10
  const label = (lot: string) => ({ system: 'Straumann BLX', article: '', lot, platform: 'RB', diameterMm: 3.75, lengthMm: 10 })
  const drafts = applyLabels([{ ...newDraft(1, 16), lot: 'СВОЯ' }, newDraft(2, 26, 'Osstem')], [label('A1'), label('A2')], () => key++)
  expect(drafts.map((d) => [d.tooth, d.lot, d.system, d.diameter])).toEqual([[16, 'СВОЯ', '', ''], [26, 'A1', 'Straumann BLX', '3,75'], [null, 'A2', 'Straumann BLX', '3,75']])
  expect(problemsOf(drafts[2]!, false)).toEqual({ tooth: 'Выберите зуб' })
  expect(problemsOf({ ...newDraft(3, 36), diameter: '45' }, false)).toEqual({ system: 'Напишите систему — она на наклейке', diameter: 'Диаметр — от 1 до 10 мм' })
  expect(problemsOf(newDraft(3, 36), true)).toEqual({})
})

test('номер по каталогу и платформа — от размера: сменили размер или систему — чужие не остаются, свои руками — остаются', () => {
  const [mini, regular] = SYSTEMS[0]!.sizes as [KnownSize, KnownSize]
  const picked = pickSize(newDraft(1, 36, 'Osstem TS III'), regular, SYSTEMS)
  expect(picked).toMatchObject({ diameter: '4,5', length: '10', article: 'TS3S4510S', platform: 'Regular' })
  expect(pickSize(picked, mini, SYSTEMS)).toMatchObject({ diameter: '3,5', article: 'TS3M3510S', platform: 'Mini' })
  expect(withSize(picked, { diameter: '5' }, SYSTEMS)).toMatchObject({ diameter: '5', article: '', platform: '' })
  expect(withSize(picked, { system: 'Straumann BLX' }, SYSTEMS)).toMatchObject({ system: 'Straumann BLX', diameter: '4,5', article: '', platform: '' })
  expect(withSize({ ...picked, article: 'СВОЙ' }, { length: '8' }, SYSTEMS)).toMatchObject({ length: '8', article: 'СВОЙ', platform: '' })
})

test('зуб отмечен имплантом на карте — «Записать размер и партию»: зуб, врач, система и срок уже стоят', async () => {
  const sent = backend(ofPatient({ unrecorded: [36] }))
  const user = userEvent.setup()
  show(<PatientImplants patient={PATIENT} marked={[36]} start={{ appointmentId: 70, placedOn: '2026-11-10', doctorId: 2 }} />)
  const block = await screen.findByRole('region', { name: 'Импланты' })
  expect(block).toHaveTextContent('Имплант 36: на карте зубов отмечено, а система, размер и партия не записаны')
  await user.click(within(block).getByRole('button', { name: 'Записать размер и партию' }))
  const form = await screen.findByRole('dialog', { name: 'Записать имплант' })
  expect(within(form).getByRole('combobox', { name: 'Система' })).toHaveValue('Osstem TS III')
  await user.click(within(form).getByRole('button', { name: 'Ø 4,5 × 10 мм' }))
  await user.type(within(form).getByRole('textbox', { name: 'Партия (LOT)' }), 'FTS22A031')
  // Нижняя челюсть — обычный срок клиники, 3 месяца; поменяли на 2
  expect(within(form).getByRole('button', { name: '3 месяца' })).toHaveAttribute('aria-pressed', 'true')
  await user.click(within(form).getByRole('button', { name: '2 месяца' }))
  expect(form).toHaveTextContent('С 10.01.2027 имплант встанет в «Пора ставить коронку»')
  await user.click(within(form).getByRole('button', { name: 'Записать' }))
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  expect(sent).toEqual([{ method: 'POST', path: '', body: {
    elsewhere: false, placedOn: '2026-11-10', doctorId: 2, appointmentId: 70,
    implants: [{ tooth: 36, crownFrom: '2027-01-10', details: { system: 'Osstem TS III', article: 'TS3S4510S', lot: 'FTS22A031', platform: 'Regular', diameterMm: 4.5, lengthMm: 10, note: '' } }],
  } }])
  expect(block).toHaveTextContent('FTS22A031')
  expect(within(block).queryByRole('button', { name: 'Записать размер и партию' })).toBeNull()
})

test('наклейка с фото заполняет форму; зуб выбирают номером; без системы — ошибка словами', async () => {
  const sent = backend(ofPatient({ implants: [implant(1, 46)], systems: [] }))
  server.use(http.post('*/api/implants/label', () => HttpResponse.json([
    { system: 'Dentium SuperLine', article: 'FX4010SW', lot: 'DS5520', platform: '', diameterMm: 4, lengthMm: 10, expiresOn: '2026-01-31' },
  ] satisfies Schemas['ImplantLabelsLabel'][])))
  const user = userEvent.setup()
  show(<PatientImplants patient={PATIENT} />)
  await user.click(await screen.findByRole('button', { name: '＋ Имплант' }))
  const form = await screen.findByRole('dialog', { name: 'Записать имплант' })
  expect(within(form).getByRole('button', { name: 'Зуб 46' })).toBeDisabled()
  await user.click(within(form).getByRole('button', { name: 'Записать' }))
  expect(form).toHaveTextContent('Выберите зуб')
  await user.click(within(form).getByRole('button', { name: 'Зуб 24' }))
  await user.click(within(form).getByRole('button', { name: 'Записать' }))
  expect(form).toHaveTextContent('Напишите систему — она на наклейке')

  await user.upload(form.querySelector<HTMLInputElement>('input[type=file]')!, new File(['%PDF'], 'label.pdf', { type: 'application/pdf' }))
  expect(await within(form).findByText('Заполнено с наклейки: 1. Проверьте размер и партию.')).toBeInTheDocument()
  expect(within(form).getByRole('textbox', { name: 'Партия (LOT)' })).toHaveValue('DS5520')
  expect(within(form).getByRole('alert')).toHaveTextContent('На наклейке срок годности до 31.01.2026 — раньше дня установки')
  // Верхняя челюсть — 6 месяцев; «Решим позже» — срока нет
  expect(within(form).getByRole('button', { name: '6 месяцев' })).toHaveAttribute('aria-pressed', 'true')
  await user.click(within(form).getByRole('button', { name: 'Решим позже' }))
  await user.click(within(form).getByRole('button', { name: 'Записать' }))
  await waitFor(() => expect(sent).toHaveLength(1))
  expect(sent[0]!.body).toMatchObject({ placedOn: '2026-11-11', implants: [{ tooth: 24, details: { system: 'Dentium SuperLine', lot: 'DS5520', diameterMm: 4 } }] })
  expect((sent[0]!.body as Schemas['ImplantsNewImplants']).implants?.[0]).not.toHaveProperty('crownFrom')
})

test('этапы: следующий шаг — кнопкой, «Имплант снят» спрашивает причину, удалить может не каждый', async () => {
  const sent = backend(ofPatient({ implants: [implant(1, 36, { crownDue: true, crownFrom: '2026-11-01', canDelete: true }), implant(2, 16), implant(3, 14, { stage: 'REMOVED', removedOn: '2026-10-20', removedReason: 'NOT_HEALED' })] }))
  const user = userEvent.setup()
  show(<PatientImplants patient={PATIENT} />)
  const cards = within(await screen.findByRole('region', { name: 'Импланты' })).getAllByRole('listitem').filter((li) => li.className === 'implant-card')
  expect(cards.map((c) => within(c).getByRole('heading').textContent)).toEqual(['36 Osstem TS III', '16 Osstem TS III', '14 Osstem TS III'])
  expect(cards[0]).toHaveTextContent('Пора ставить коронку')
  expect(cards[1]).toHaveTextContent('30 из 92 дней')
  expect(cards[2]).toHaveTextContent('снят 20.10.2026 — не прижился')
  expect(within(cards[2]!).queryByRole('button', { name: /коронку|Раскрыли/ })).toBeNull()

  await user.click(within(cards[0]!).getByRole('button', { name: 'Поставили коронку' }))
  const sheet = await screen.findByRole('dialog', { name: 'Поставили коронку · 36' })
  await user.click(within(sheet).getByRole('button', { name: 'Цирконий, на винте' }))
  await user.click(within(sheet).getByRole('button', { name: 'Отметить' }))
  await waitFor(() => expect(sent[0]).toEqual({ method: 'PUT', path: '/1/stages/CROWNED', body: { on: '2026-11-11', crown: 'Цирконий, на винте' } }))

  await user.click(within(cards[1]!).getByRole('button', { name: 'Действия: имплант 16' }))
  expect(screen.queryByRole('menuitem', { name: /Удалить запись/ })).toBeNull()
  await user.click(screen.getByRole('menuitem', { name: 'Имплант снят…' }))
  const removed = await screen.findByRole('dialog', { name: 'Имплант снят · 16' })
  await user.click(within(removed).getByRole('button', { name: 'Отметить снятым' }))
  expect(removed).toHaveTextContent('Выберите, почему сняли')
  await user.click(within(removed).getByRole('button', { name: 'Воспаление' }))
  await user.click(within(removed).getByRole('button', { name: 'Отметить снятым' }))
  await waitFor(() => expect(sent[1]).toEqual({ method: 'PUT', path: '/2/stages/REMOVED', body: { on: '2026-11-11', reason: 'INFLAMED' } }))
})

test('паспорт: свои импланты листом, снятого и чужого нет; чего не записали — прочерк', async () => {
  backend(ofPatient({ implants: [implant(1, 36, { lot: '' }), implant(2, 16, { stage: 'CROWNED', crownedOn: '2026-11-01', crown: 'Цирконий, на винте' }), implant(3, 24, { stage: 'REMOVED', removedOn: '2026-10-20' }), implant(4, 46, { elsewhere: true })] }))
  const user = userEvent.setup()
  show(<PatientImplants patient={PATIENT} />)
  await user.click(await screen.findByRole('button', { name: 'Паспорт имплантов' }))
  const paper = await screen.findByRole('article')
  expect(within(paper).getAllByRole('region').map((r) => r.getAttribute('aria-label'))).toEqual(['Зуб 36', 'Зуб 16'])
  expect(paper).toHaveTextContent('Вымышленная Айгуль')
  expect(within(paper).getByRole('region', { name: 'Зуб 36' })).toHaveTextContent('Партия (LOT)—')
  expect(within(paper).getByRole('region', { name: 'Зуб 16' })).toHaveTextContent('Цирконий, на винте, 01.11.2026')
})

test('медкарта закрыта (403) или имплантов нет — блока нет', async () => {
  let asked = 0
  server.use(http.get('*/api/patients/5/implants', () => { asked++; return HttpResponse.json({ title: 'Нет доступа', status: 403 }, { status: 403 }) }))
  const { unmount } = show(<PatientImplants patient={PATIENT} />)
  await waitFor(() => expect(asked).toBe(1))
  expect(screen.queryByRole('region')).toBeNull()
  unmount()
  backend(ofPatient())
  show(<PatientImplants patient={PATIENT} marked={[]} />)
  await waitFor(() => expect(screen.queryByRole('region')).toBeNull())
})

const row = (id: number, patientName: string, extra: Partial<Implant> = {}, nextVisitAt?: string): RegistryRow => ({
  patientId: id, patientName, nextVisitAt, implant: implant(id, 36, extra) })
const REGISTRY: Registry = {
  implants: [row(1, 'Вымышленная Айгуль', { crownDue: true, crownFrom: '2026-11-01' }), row(2, 'Примеров Эмиль', { lot: 'KP382', system: 'Straumann BLX' }, '2026-11-20T05:00:00Z'),
    row(3, 'Образцов Данияр', { stage: 'CROWNED', crownedOn: '2026-05-05', lot: 'KP382', system: 'Straumann BLX' })],
  unrecorded: [{ patientId: 8, patientName: 'Тестова Гульнара', teeth: [45, 46] }],
}

test('реестр: сначала «Пора ставить коронку», партия ищется по всем записям, отметка без записи — «Записать»', async () => {
  server.use(http.get('*/api/implants', () => HttpResponse.json(REGISTRY)))
  const picked: ImplantPick[] = []
  const user = userEvent.setup()
  show(<ImplantRegister picked={null} onPick={(p) => picked.push(p)} />)
  const views = await screen.findByRole('group', { name: 'Какие импланты показать' })
  expect(within(views).getAllByRole('button').map((b) => b.textContent)).toEqual(['1Пора ставить коронку', '1Приживаются', '1С коронкой', '3Все записи'])
  expect(within(views).getByRole('button', { name: /Пора ставить/ })).toHaveAttribute('aria-pressed', 'true')
  const names = () => [...document.querySelectorAll('.implant-row-who .row-link')].map((b) => b.textContent)
  expect(names()).toEqual(['Вымышленная Айгуль'])
  expect(screen.getByRole('list', { name: /Пора ставить коронку/ })).toHaveTextContent('не записан')

  // Партию отозвали — видно всех, у кого она стоит, и с коронкой тоже
  await user.type(screen.getByRole('searchbox', { name: 'Поиск импланта' }), 'kp382')
  expect(names()).toEqual(['Примеров Эмиль', 'Образцов Данияр'])
  await user.click(screen.getByRole('button', { name: 'Образцов Данияр' }))
  expect(picked).toEqual([{ patientId: 3, id: 3 }])
  await user.clear(screen.getByRole('searchbox', { name: 'Поиск импланта' }))
  await choose(screen.getByRole('combobox', { name: 'Система' }), 'Osstem TS III')
  expect(names()).toEqual(['Вымышленная Айгуль'])

  await user.click(screen.getByText('Отмечены на карте зубов, но не записаны'))
  await user.click(screen.getByRole('button', { name: 'Записать' }))
  expect(picked[1]).toEqual({ patientId: 8 })
  await user.click(screen.getByText('По системам: сколько поставили и сняли'))
  const table = screen.getByRole('table', { name: 'По системам' })
  expect(within(table).getAllByRole('row').map((r) => r.textContent)).toEqual(['СистемаПоставилиС коронкойСняли', 'Straumann BLX21—', 'Osstem TS III10—'])
})

test('реестр пуст — сказано, откуда появятся импланты', async () => {
  server.use(http.get('*/api/implants', () => HttpResponse.json({ implants: [], unrecorded: [] } satisfies Registry)))
  show(<ImplantRegister picked={null} onPick={() => undefined} />)
  expect(await screen.findByText('Имплантов в учёте пока нет')).toBeInTheDocument()
})

describe('«Пациенты → Импланты» в приложении', () => {
  beforeAll(warmSections, 60_000)

  test('пункт есть, только где ставят импланты; строка открывает импланты пациента, оттуда — запись и карточка', async () => {
    const card: Schemas['PatientCard'] = {
      patient: { id: 5, fullName: 'Вымышленная Айгуль', telegram: false }, done: 0, noShow: 0, cancelled: 0, upcoming: [], past: [],
      metrics: { visits: 0, counted: 0, oftenCancels: false }, access: { medical: true, money: true },
    }
    server.use(
      http.get('*/api/patient/me', () => HttpResponse.json(SURGEON)),
      http.get('*/api/implants', () => HttpResponse.json({ implants: [{ ...REGISTRY.implants[0]!, patientId: 5 }], unrecorded: [] } satisfies Registry)),
      http.get('*/api/patients/5/implants', () => HttpResponse.json(ofPatient({ implants: [implant(1, 36, { crownDue: true })] }))),
      http.get('*/api/appointments/by-patient/5', () => HttpResponse.json(card)),
    )
    window.location.hash = '/patients/implants'
    const user = userEvent.setup()
    renderApp()
    await user.click(await screen.findByRole('button', { name: 'Вымышленная Айгуль' }))
    const panel = await screen.findByRole('complementary', { name: 'Импланты: Вымышленная Айгуль' })
    expect(await within(panel).findByText('Поставили коронку')).toBeInTheDocument()
    expect(within(panel).getByRole('button', { name: '＋ Записать' })).toBeInTheDocument()
    await user.click(within(panel).getByRole('button', { name: 'Карточка пациента' }))
    await waitFor(() => expect(screen.queryByRole('complementary', { name: 'Импланты: Вымышленная Айгуль' })).toBeNull())
  })

  test('имплантов клиника не ставит — пункта в меню нет', async () => {
    server.use(http.get('*/api/patient/me', () => HttpResponse.json({ ...SURGEON, implants: undefined })))
    window.location.hash = '/patients'
    renderApp()
    const row = await screen.findByRole('navigation', { name: 'Подразделы: Пациенты' })
    expect(await within(row).findByRole('link', { name: 'Рентген' })).toBeInTheDocument()
    expect(within(row).queryByRole('link', { name: 'Импланты' })).toBeNull()
  })
})
