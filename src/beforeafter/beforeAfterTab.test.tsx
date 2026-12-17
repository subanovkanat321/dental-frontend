import { QueryClientProvider } from '@tanstack/react-query'
import { createEvent, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { createQueryClient } from '../api/queryClient'
import { jpegWithShotTime } from '../test/exifJpeg'
import { appointment, me } from '../test/fixtures'
import { server } from '../test/server'
import { BeforeAfterTab } from './BeforeAfterTab'
import { exifDateTime, shotTimeOf } from './exif'
import { bishkekMs, groupShots, isRaw, visitAt, visitsFor, type Visit } from './sorting'

/**
 * «Клиника → До и после» (до 2026-12-09 — в «Пациентах»): время съёмки из EXIF, подбор приёма по времени, группы, RAW, загрузка в файлы пациентов,
 * «Новая работа» и «Работы». Пациенты и фото вымышленные; сжатие (`resizePhoto`) подменено.
 */
vi.mock('../medical/thumb', () => ({ resizePhoto: (file: Blob) => Promise.resolve(file) }))

const DAY = '2026-12-07'
/** Приём по Бишкеку: «14:00»–«14:45». */
function visit(id: number, from: string, to: string, name: string, extra: Partial<Schemas['AppointmentView']> = {}) {
  return {
    ...appointment(id, 1, from, name),
    startAt: new Date(`${DAY}T${from}:00+06:00`).toISOString(),
    endAt: new Date(`${DAY}T${to}:00+06:00`).toISOString(),
    ...extra,
  } satisfies Schemas['AppointmentView']
}

const camera = (name: string, time: string | null) =>
  new File([(time ? jpegWithShotTime(`${DAY.replace(/-/g, ':')} ${time}`) : new Uint8Array([0xff, 0xd8, 0xff, 0xd9])) as BlobPart], name, { type: 'image/jpeg' })

describe('EXIF', () => {
  test('время съёмки DateTimeOriginal — в обоих порядках байтов; без EXIF и не JPEG — null', () => {
    expect(shotTimeOf(jpegWithShotTime('2026:12:07 14:03:22').buffer as ArrayBuffer)).toBe('2026-12-07T14:03:22')
    expect(shotTimeOf(jpegWithShotTime('2026:12:07 09:15:00', false).buffer as ArrayBuffer)).toBe('2026-12-07T09:15:00')
    expect(shotTimeOf(new Uint8Array([0xff, 0xd8, 0xff, 0xd9]).buffer)).toBeNull()
    expect(shotTimeOf(new Uint8Array([0x89, 0x50, 0x4e, 0x47]).buffer)).toBeNull()
    expect(exifDateTime('0000:00:00 00:00:00')).toBeNull()
  })

  test('время камеры — местное бишкекское: 14:00 по Бишкеку = 08:00 UTC', () => {
    expect(new Date(bishkekMs('2026-12-07T14:00:00')).toISOString()).toBe('2026-12-07T08:00:00.000Z')
  })
})

describe('подбор приёма', () => {
  const visits: Visit[] = visitsFor([
    visit(1, '10:00', '10:45', 'Айгуль Вымышленная'),
    visit(2, '11:00', '11:30', 'Бакыт Вымышленный'),
    visit(3, '12:00', '12:30', 'Отменивший Вымышленный', { status: 'CANCELLED' }),
  ])

  test('внутри приёма и в запасе ±20 минут; при перекрытии запасов — тот, внутри которого снято; иначе — никто', () => {
    expect(visitAt('2026-12-07T10:20:00', visits)?.id).toBe(1)
    expect(visitAt('2026-12-07T09:45:00', visits)?.id).toBe(1)
    expect(visitAt('2026-12-07T10:50:00', visits)?.id).toBe(1)
    expect(visitAt('2026-12-07T11:00:30', visits)?.id).toBe(2)
    expect(visitAt('2026-12-07T11:45:00', visits)?.id).toBe(2)
    // Отменённый приём не подбираем
    expect(visitAt('2026-12-07T12:10:00', visits)).toBeNull()
    expect(visitAt('2026-12-07T16:00:00', visits)).toBeNull()
  })

  test('группы — по времени приёма, «Без приёма» последней, внутри — по времени съёмки', () => {
    const f = (n: string) => new File([], n)
    const groups = groupShots([
      { file: f('c.jpg'), local: '2026-12-07T11:10:00' },
      { file: f('b.jpg'), local: '2026-12-07T10:30:00' },
      { file: f('a.jpg'), local: '2026-12-07T10:05:00' },
      { file: f('x.jpg'), local: null },
      { file: f('y.jpg'), local: '2026-12-07T18:00:00' },
    ], visits)
    expect(groups.map((g) => [g.visit?.id ?? 'none', g.shots.map((s) => s.file.name)])).toEqual([
      [1, ['a.jpg', 'b.jpg']], [2, ['c.jpg']], ['none', ['x.jpg', 'y.jpg']],
    ])
  })

  test('RAW узнаём по расширению', () => {
    expect(['IMG_1.CR3', 'a.nef', 'b.ARW', 'c.dng'].every((n) => isRaw(new File([], n)))).toBe(true)
    expect(isRaw(new File([], 'IMG_1.JPG'))).toBe(false)
  })
})

function backend() {
  const uploads: { patient: number; kind: FormDataEntryValue | null; takenOn: FormDataEntryValue | null }[] = []
  server.use(
    http.get('*/api/appointments', ({ request }) => {
      const url = new URL(request.url)
      if (url.searchParams.get('date') !== DAY || url.searchParams.get('doctorId') !== '1') return HttpResponse.json([])
      return HttpResponse.json([visit(11, '14:00', '14:40', 'Айгуль Вымышленная'), visit(12, '15:00', '15:30', 'Бакыт Вымышленный')])
    }),
    http.post('*/api/patients/search', () => HttpResponse.json([{ id: 77, fullName: 'Динара Вымышленная', telegram: false }] satisfies Schemas['PatientView'][])),
    http.post('*/api/patients/:id/files', async ({ request, params }) => {
      const form = await request.formData()
      uploads.push({ patient: Number(params.id), kind: form.get('kind'), takenOn: form.get('takenOn') })
      return HttpResponse.json({ id: uploads.length, kind: 'PHOTO', canDelete: true, sizeBytes: 3 } satisfies Schemas['PatientFilesView'], { status: 201 })
    }),
  )
  return uploads
}

function renderTab(who = me) {
  render(
    <QueryClientProvider client={createQueryClient({ queries: { retry: false } })}>
      <BeforeAfterTab me={who} />
    </QueryClientProvider>,
  )
}

function dropFiles(target: HTMLElement, files: File[]) {
  const dataTransfer = { files, types: ['Files'], dropEffect: 'none' }
  const over = createEvent.dragOver(target)
  Object.defineProperty(over, 'dataTransfer', { value: dataTransfer })
  fireEvent(target, over)
  const drop = createEvent.drop(target)
  Object.defineProperty(drop, 'dataTransfer', { value: dataTransfer })
  fireEvent(target, drop)
}

test('пачку с фотоаппарата раскладывает по приёмам врача; RAW — понятное сообщение; одна кнопка загружает в файлы пациентов', async () => {
  const uploads = backend()
  renderTab({ ...me, admin: false })
  const zone = screen.getByRole('region', { name: 'Разложить фото по пациентам' })
  dropFiles(zone, [
    camera('IMG_1.JPG', '13:55:10'), camera('IMG_2.JPG', '14:38:00'), camera('IMG_3.JPG', '15:10:00'),
    camera('IMG_4.JPG', null), new File([new Uint8Array([1])], 'IMG_5.CR3'),
  ])

  expect(await within(zone).findByRole('alert')).toHaveTextContent('Это RAW — загрузите JPEG (в камере включите RAW+JPEG). Пропущено: 1')
  const groups = await within(zone).findByRole('list', { name: 'Группы фото' })
  const items = within(groups).getAllByRole('listitem')
  expect(items.map((li) => li.getAttribute('aria-label'))).toEqual(['14:00 · Айгуль Вымышленная', '15:00 · Бакыт Вымышленный', 'Без приёма'])
  expect(items[0]).toHaveTextContent('— 2 фото')
  // «Без приёма» без пациента не загружается: 3 из 4
  expect(within(zone).getByRole('button', { name: 'Загрузить 3 фото' })).toBeEnabled()

  // Бакыта не загружаем, «Без приёма» — Динаре
  await userEvent.click(within(items[1]!).getByLabelText('Не загружать'))
  await userEvent.type(within(items[2]!).getByLabelText('Найти пациента'), 'Ди')
  await userEvent.click(await within(items[2]!).findByRole('button', { name: 'Динара Вымышленная' }))
  expect(items[2]).toHaveTextContent('В карточку: Динара Вымышленная')

  await userEvent.click(within(zone).getByRole('button', { name: 'Загрузить 3 фото' }))
  await waitFor(() => expect(within(zone).getByRole('status')).toHaveTextContent('Загружено: 3 фото'))
  expect(uploads.map((u) => u.patient).sort()).toEqual([11, 11, 77])
  expect(uploads.every((u) => u.kind === 'PHOTO')).toBe(true)
  expect(uploads.filter((u) => u.patient === 11).map((u) => u.takenOn)).toEqual([DAY, DAY])
  // Загруженное ушло из списка, пропущенное (Бакыт) осталось
  expect(within(zone).getAllByRole('listitem').map((li) => li.getAttribute('aria-label'))).toEqual(['15:00 · Бакыт Вымышленный'])
})

test('телефон: «📷 Снять» и «🖼 Из галереи / файлов» вместо системной кнопки, без «перетащите»; компьютер — «📎 Выбрать фото»', async () => {
  backend()
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('coarse'), media: query, addEventListener() {}, removeEventListener() {}, onchange: null,
    addListener() {}, removeListener() {}, dispatchEvent: () => false,
  }))
  renderTab({ ...me, admin: false })
  const zone = screen.getByRole('region', { name: 'Разложить фото по пациентам' })
  expect(within(zone).getByLabelText('Снять фото камерой')).toHaveAttribute('capture', 'environment')
  const gallery = within(zone).getByLabelText('Фото с фотоаппарата')
  expect(gallery).not.toHaveAttribute('capture')
  expect(gallery).toHaveAttribute('multiple')
  expect(within(zone).getByText('📷 Снять')).toBeInTheDocument()
  expect(within(zone).getByText('🖼 Из галереи / файлов')).toBeInTheDocument()
  expect(zone).not.toHaveTextContent(/перетащите/i)
  expect(zone).toHaveTextContent('Выберите фото за день (JPEG) или снимите сейчас.')
  vi.unstubAllGlobals()
})

test('руководитель без кресла выбирает врача, чьи приёмы смотреть', async () => {
  backend()
  renderTab({ ...me, doctorId: undefined })
  const zone = screen.getByRole('region', { name: 'Разложить фото по пациентам' })
  expect(within(zone).getByRole('button', { name: /Чьи приёмы/ })).toBeInTheDocument()
})

test('«Новая работа»: пациент из поиска — его фото и согласие; без согласия собрать нельзя', async () => {
  backend()
  server.use(
    http.get('*/api/patients/77/files', () => HttpResponse.json([
      { id: 1, kind: 'PHOTO', takenOn: '2026-10-01', canDelete: true, sizeBytes: 3 },
      { id: 2, kind: 'PHOTO', takenOn: '2026-12-01', canDelete: true, sizeBytes: 3 },
      { id: 3, kind: 'XRAY', canDelete: true, sizeBytes: 3 },
    ] satisfies Schemas['PatientFilesView'][])),
    http.get('*/api/patients/77/publication-consent', () => HttpResponse.json({} satisfies Schemas['PublicationConsentsView'])),
    http.get('*/api/clinic/post-ai', () => HttpResponse.json({ available: false, on: false })),
    http.get('*/api/patients/77/files/:id', () => new HttpResponse(new Uint8Array([1]), { headers: { 'Content-Type': 'image/jpeg' } })),
  )
  renderTab()
  await userEvent.click(screen.getByRole('button', { name: 'Новая работа' }))
  await userEvent.type(screen.getByLabelText('Пациент'), 'Ди')
  await userEvent.click(await screen.findByRole('button', { name: 'Динара Вымышленная' }))

  const photos = await screen.findByRole('list', { name: 'Фото пациента' })
  expect(within(photos).getAllByRole('listitem')).toHaveLength(2)
  expect(screen.getByRole('button', { name: 'Собрать картинку «до / после»' })).toBeDisabled()
  expect(screen.getByText('Сначала отметьте согласие пациента на публикацию.')).toBeInTheDocument()
})

test('«Работы»: готовые картинки клиники, фильтр «врач» уходит на сервер', async () => {
  const asked: (string | null)[] = []
  server.use(http.get('*/api/before-after/works', ({ request }) => {
    const doctorId = new URL(request.url).searchParams.get('doctorId')
    asked.push(doctorId)
    return HttpResponse.json((doctorId === '2' ? [] : [
      { fileId: 5, patientId: 77, patientName: 'Динара Вымышленная', createdAt: '2026-12-01T08:00:00Z', doctorId: 1, createdBy: 'Айгерим Садыкова', postText: 'Улыбка за месяц' },
    ]) satisfies Schemas['BeforeAfterWorksWork'][])
  }))
  renderTab()
  await userEvent.click(screen.getByRole('button', { name: 'Работы' }))
  const list = await screen.findByRole('list', { name: 'Готовые картинки' })
  expect(within(list).getByText('Динара Вымышленная')).toBeInTheDocument()
  expect(within(list).getByText(/Айгерим Садыкова/)).toBeInTheDocument()
  expect(within(list).getByRole('button', { name: '📋 Текст поста' })).toBeInTheDocument()

  await userEvent.click(screen.getByRole('button', { name: /Собрал\(а\)/ }))
  await userEvent.click(await screen.findByRole('option', { name: /Дастан/ }))
  expect(await screen.findByText('У этого врача готовых картинок нет')).toBeInTheDocument()
  expect(asked).toEqual([null, '2'])
})

test('«На сайт врача»: без письменного согласия и проверки «без примет» не отправить; отправили — «На сайте», «Снять с сайта» снимает', async () => {
  let site: Schemas['BeforeAfterPublicationsState'] | undefined
  let sent: unknown = null
  let removed = false
  server.use(
    http.get('*/api/before-after/works', () => HttpResponse.json([
      { fileId: 5, patientId: 77, patientName: 'Динара Вымышленная', createdAt: '2026-12-01T08:00:00Z', doctorId: 1, createdBy: 'Айгерим Садыкова', site },
    ] satisfies Schemas['BeforeAfterWorksWork'][])),
    http.put('*/api/patients/77/files/5/site', async ({ request }) => {
      sent = await request.json()
      site = { publicId: '0b6f8a52-1c1e-4b7a-9d55-3f2f3c1a7e10', doctorId: 1, doctorName: 'Айгерим Садыкова', consentSignedOn: '2026-12-10',
        recordedBy: 'Айгерим Садыкова', withdrawnByPatient: false, onSite: true }
      return HttpResponse.json(site)
    }),
    http.delete('*/api/patients/77/files/5/site', () => {
      removed = true
      site = { ...site!, onSite: false, withdrawnAt: '2026-12-11T08:00:00Z' }
      return new HttpResponse(null, { status: 204 })
    }),
  )
  renderTab()
  await userEvent.click(screen.getByRole('button', { name: 'Работы' }))
  await userEvent.click(await screen.findByRole('button', { name: 'На сайт врача' }))
  const form = screen.getByRole('form', { name: 'На сайт врача' })
  const go = within(form).getByRole('button', { name: 'Опубликовать' })
  expect(go).toBeDisabled()
  await userEvent.click(within(form).getByLabelText('Пациент подписал согласие на публикацию этой работы на сайте'))
  expect(go).toBeDisabled()
  await userEvent.click(within(form).getByLabelText(/нет лица/))
  await userEvent.click(go)
  expect(await screen.findByText('✓ На сайте врача: Айгерим Садыкова')).toBeInTheDocument()
  expect(sent).toMatchObject({ doctorId: 1, consentWritten: true, noIdentity: true })
  expect((sent as { consentSignedOn: string }).consentSignedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/)

  await userEvent.click(screen.getByRole('button', { name: 'Снять с сайта' }))
  expect(await screen.findByRole('button', { name: 'На сайт врача' })).toBeInTheDocument()
  expect(removed).toBe(true)
})

test('«На сайт врача»: снял сам пациент — снова не публикуется, у другой работы кнопка есть', async () => {
  server.use(http.get('*/api/before-after/works', () => HttpResponse.json([
    { fileId: 5, patientId: 77, patientName: 'Динара Вымышленная', createdAt: '2026-12-01T08:00:00Z', doctorId: 1,
      site: { doctorId: 1, withdrawnByPatient: true, onSite: false, withdrawnAt: '2026-12-10T08:00:00Z' } },
    { fileId: 6, patientId: 78, patientName: 'Бакыт Вымышленный', createdAt: '2026-12-01T08:00:00Z', doctorId: 1 },
  ] satisfies Schemas['BeforeAfterWorksWork'][])))
  renderTab()
  await userEvent.click(screen.getByRole('button', { name: 'Работы' }))
  expect(await screen.findByText('Пациент снял работу с сайта — снова не публикуется.')).toBeInTheDocument()
  expect(screen.getAllByRole('button', { name: 'На сайт врача' })).toHaveLength(1)
})

test('«На сайт врача»: скрыла команда Tish — причина видна, «Снять с сайта» можно, «На сайт врача» нет', async () => {
  server.use(http.get('*/api/before-after/works', () => HttpResponse.json([
    { fileId: 5, patientId: 77, patientName: 'Динара Вымышленная', createdAt: '2026-12-01T08:00:00Z', doctorId: 1,
      site: { doctorId: 1, withdrawnByPatient: false, onSite: false, hiddenAt: '2026-12-17T08:00:00Z', hiddenReason: 'Видно лицо пациента' } },
  ] satisfies Schemas['BeforeAfterWorksWork'][])))
  renderTab()
  await userEvent.click(screen.getByRole('button', { name: 'Работы' }))
  expect(await screen.findByText('Скрыто командой Tish: Видно лицо пациента')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Снять с сайта' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'На сайт врача' })).not.toBeInTheDocument()
})
