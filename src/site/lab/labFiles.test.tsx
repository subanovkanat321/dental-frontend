import { screen, waitFor, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../../api/client'
import { fakeLab, labClient, labFile, labOrder, labTask, openLab, tishClinic, tishOrder, warmLab } from '../../test/lab'
import { server } from '../../test/server'
import { MAX_BYTES, sizeText } from './labFileTexts'

/** «Фото и файлы» заказа: снимок работы, скан, PDF — у своего заказа, у наряда клиники Tish и у задания техника. */
beforeAll(warmLab, 60_000)
beforeEach(() => localStorage.clear())
afterEach(() => {
  window.history.replaceState(null, '', '/')
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const card = async () => within((await screen.findByRole('heading', { name: /^Фото и файлы/ })).closest('section')!)
const image = (name: string) => new File(['a'], name, { type: 'image/jpeg' })
/** Фото ужимает браузер: в тестовом холста нет. */
const camera = () => {
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((done) => done(new Blob(['jpg'], { type: 'image/jpeg' })))
  vi.stubGlobal('createImageBitmap', vi.fn(async (file: File) => {
    if (file.name.startsWith('битое')) throw new Error('decode')
    return { width: 3000, height: 2000 }
  }))
}

test('Паспорт работы: материалы и партии подставлены, готовый PDF — в файлах заказа', async () => {
  const lab = fakeLab({ own: { clients: [labClient()], orders: [labOrder({ status: 'DONE' })] } })
  let sent: unknown
  server.use(
    http.get('*/web/l/own/orders/9/passport', () => HttpResponse.json({ materials: [{ name: 'Диск циркония', lot: 'Z-15' }, { name: 'Глазурь' }] } satisfies Schemas['LabPassportViewsBlank'])),
    http.post('*/web/l/own/orders/9/passport', async ({ request }) => {
      sent = await request.json()
      lab.files = [labFile(5, { name: 'Паспорт работы № 9.pdf', photo: false, clinic: 'SHOWN' })]
      return HttpResponse.json({ files: lab.files, max: 20 } satisfies Schemas['LabFileViewsFiles'])
    }),
  )
  const { user } = openLab('#/orders/own/9')
  const files = await card()
  await user.click(files.getByRole('button', { name: 'Паспорт работы' }))
  const form = within(await screen.findByRole('form', { name: 'Паспорт работы' }))
  expect(form.getByRole('textbox', { name: 'Партия 1' })).toHaveValue('Z-15')
  await user.click(form.getByRole('button', { name: 'Убрать материал 2' }))
  await user.clear(form.getByRole('textbox', { name: 'Гарантия, месяцев' }))
  await user.type(form.getByRole('textbox', { name: 'Гарантия, месяцев' }), '24')
  await user.click(form.getByRole('button', { name: 'Кыргызский' }))
  await user.click(form.getByRole('button', { name: 'Сделать паспорт' }))
  expect(await files.findByRole('link', { name: /Паспорт работы № 9\.pdf/ })).toHaveTextContent('видит клиника')
  expect(sent).toEqual({ months: 24, lang: 'ky', materials: [{ name: 'Диск циркония', lot: 'Z-15' }] })
  // В следующий раз срок уже подставлен
  await user.click(files.getByRole('button', { name: 'Паспорт работы' }))
  expect(await screen.findByRole('textbox', { name: 'Гарантия, месяцев' })).toHaveValue('24')
})

test('Паспорт — только у готовой работы', async () => {
  fakeLab({ own: { clients: [labClient()], orders: [labOrder({ status: 'IN_WORK' })] } })
  openLab('#/orders/own/9')
  const files = await card()
  expect(files.queryByRole('button', { name: 'Паспорт работы' })).toBeNull()
})

test('Размер файла — словами', () => {
  expect([100, 348_160, 2_516_582, 3 * 1024 * 1024].map((n) => sizeText('ru', n))).toEqual(['1 КБ', '340 КБ', '2,4 МБ', '3 МБ'])
})

test('Руководитель: скан скачивается, фото добавляются по нескольку и открываются на весь экран, лишнее удаляется', async () => {
  camera()
  const lab = fakeLab({ own: { clients: [labClient()], orders: [labOrder()] }, files: [labFile(1, { name: 'каркас.stl', photo: false, bytes: 2_516_582, tech: 'Азамат', stage: 'Каркас' })] })
  const { user } = openLab('#/orders/own/9')
  const files = await card()
  const scan = await files.findByRole('link', { name: /каркас\.stl/ })
  expect(scan).toHaveAttribute('href', '/web/l/files/1')
  expect(scan).toHaveAttribute('download', 'каркас.stl')
  expect(scan).toHaveTextContent('2,4 МБ · Каркас · Азамат')

  await user.upload(files.getByLabelText('Фото'), [image('IMG_1.jpg'), image('битое.jpg'), image('IMG_2.jpg')])
  await waitFor(() => expect(files.getAllByRole('button', { name: /^Фото \d: Руководитель/ })).toHaveLength(2))
  expect(await screen.findByText('Не удалось прочитать фото — выберите другое.')).toBeInTheDocument()
  expect(lab.sent.map((s) => s.what)).toEqual(['POST /web/l/own/orders/9/files', 'POST /web/l/own/orders/9/files'])

  await user.click(files.getByRole('button', { name: /^Фото 1/ }))
  await user.click(within(screen.getByRole('dialog', { name: /Руководитель/ })).getByRole('button', { name: 'Следующее' }))
  await user.click(within(screen.getByRole('dialog', { name: /Руководитель/ })).getByRole('button', { name: 'Удалить' }))
  await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Удалить' }))
  await waitFor(() => expect(files.getAllByRole('button', { name: /^Фото \d:/ })).toHaveLength(1))
  expect(lab.sent.at(-1)!.what).toBe('DELETE file 3')
})

test('Большой файл не отправляем, а отказ сервера показываем его словами', async () => {
  const lab = fakeLab({ own: { clients: [labClient()], orders: [labOrder()] } })
  const { user } = openLab('#/orders/own/9')
  const files = await card()
  const big = new File(['x'], 'челюсть.stl')
  Object.defineProperty(big, 'size', { value: MAX_BYTES + 1 })
  await user.upload(files.getByLabelText('Файл'), big)
  expect(await screen.findByText('«челюсть.stl» больше 10 МБ — такой файл не загрузить.')).toBeInTheDocument()
  expect(lab.sent).toEqual([])

  server.use(http.post('*/web/l/own/orders/:id/files', () => HttpResponse.json({ status: 422, errors: [{ field: 'file', message: 'Место под файлы закончилось — удалите лишнее у старых заказов' }] }, { status: 422 })))
  await user.upload(files.getByLabelText('Файл'), new File(['x'], 'скан.stl'))
  expect(await screen.findByText(/^Место под файлы закончилось/)).toBeInTheDocument()
})

test('Не тот вид файла и двадцать первый файл — объясняем сразу и на языке кабинета', async () => {
  const lab = fakeLab({ own: { clients: [labClient()], orders: [labOrder()] }, files: Array.from({ length: 19 }, (_, i) => labFile(i + 1, { name: `${i}.stl`, photo: false })) })
  const { user } = openLab('#/orders/own/9', '?lang=ky')
  const files = within((await screen.findByRole('heading', { name: /^Сүрөттөр жана файлдар/ })).closest('section')!)
  await user.upload(files.getByLabelText('Файл'), new File(['x'], 'смета.docx'))
  expect(await screen.findByText('«смета.docx» туура келбейт: сүрөт, PDF, STL, PLY, OBJ же архив керек.')).toBeInTheDocument()
  expect(lab.sent).toEqual([])
  await user.upload(files.getByLabelText('Файл'), [new File(['x'], 'СКАН.STL'), new File(['x'], 'лишний.stl')])
  expect(await screen.findByText('Бул заказда 20 файл бар — ашыкчасын өчүрүңүз.')).toBeInTheDocument()
  expect(lab.sent).toHaveLength(1)
})

test('Наряд клиники Tish: те же фото и файлы, пока его не отменили', async () => {
  fakeLab({ cabinet: { clinics: [tishClinic(5, 'Клиника-А', [{ number: 12 }])] }, files: [labFile(1, { tech: 'Азамат', stage: 'Каркас' })] })
  let page = tishOrder()
  server.use(http.get('*/web/l/my/5/12', () => HttpResponse.json(page)))
  const { view } = openLab('#/orders/tish/5/12')
  expect(await (await card()).findByRole('button', { name: /^Фото 1: Каркас · Азамат/ })).toBeInTheDocument()
  view.unmount()
  page = tishOrder({ state: 'CANCELLED' })
  openLab('#/orders/tish/5/12')
  expect(await screen.findByRole('heading', { name: 'Заказ отменён клиникой' })).toBeInTheDocument()
  expect(screen.queryByRole('heading', { name: /^Фото и файлы/ })).toBeNull()
})

test('Техник: видит скан руководителя и добавляет снимок со своего этапа; чужое не удалит; у свободной работы файлов нет', async () => {
  camera()
  const task = labTask()
  const lab = fakeLab({ cabinet: { technician: true, team: false }, mine: { tasks: [task] }, files: [labFile(1, { name: 'скан.stl', photo: false, removable: false })] })
  let one = { task, order: tishOrder(), stages: [] }
  server.use(http.get('*/web/l/tasks/1', () => HttpResponse.json(one)))
  const { user, view } = openLab('#/mine/1')
  const files = await card()
  expect(await files.findByRole('link', { name: /скан\.stl/ })).toBeInTheDocument()
  expect(files.queryByRole('button', { name: 'Удалить: скан.stl' })).toBeNull()
  await user.upload(files.getByLabelText('Фото'), image('готово.jpg'))
  expect(await files.findByRole('button', { name: /^Фото 1/ })).toBeInTheDocument()
  expect(lab.sent.at(-1)!.what).toBe('POST /web/l/tasks/1/files')

  view.unmount()
  one = { ...one, task: labTask({ techId: undefined, techName: undefined, step: 0 }) }
  openLab('#/mine/1')
  expect(await screen.findByRole('button', { name: 'Взять себе' })).toBeInTheDocument()
  expect(screen.queryByRole('heading', { name: /^Фото и файлы/ })).toBeNull()
})
