import { screen, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'

import { choose, fakeLab, labClient, labMenu, labPhoto, labPrice, labReady, openLab, plain, warmLab } from '../../test/lab'
import { server } from '../../test/server'
import { waitForSlow } from '../../test/wait'

/** «Прайс» и «Моя страница» кабинета лаборатории: заполнить, открыть всем, фото работ, предпросмотр. Всё вымышлено. */
beforeAll(() => Promise.all([warmLab(), import('./LabPagePreview')]).then(() => undefined), 60_000)
afterEach(() => {
  window.history.replaceState(null, '', '/')
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

const toast = (text: string | RegExp) => screen.findByText(text, { selector: '.lab-toast span' })
const agree = async (user: ReturnType<typeof openLab>['user'], name: string) => user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name }))
const names = () => screen.getAllByRole('textbox', { name: /^Работа \d+$/ }).map((i) => (i as HTMLInputElement).value)

test('Прайс с нуля: готовый список, цена и срок, Enter ведёт вниз и добавляет строку; лишнее и пустое не уходит', async () => {
  const lab = fakeLab()
  const { user } = openLab('#/prices')
  await user.click(await screen.findByRole('button', { name: 'Взять готовый список работ' }))
  expect(names()).toHaveLength(22)
  // Готовый список ещё не сохранён — сохранить предлагает полоса внизу
  expect(screen.getByText('Правки не сохранены')).toBeInTheDocument()
  while (names().length > 2) await user.click(screen.getAllByRole('button', { name: /— удалить$/ })[2]!)
  await user.type(screen.getByRole('textbox', { name: 'Цена: Коронка металлокерамическая' }), '5 500 сом{Enter}')
  // Enter — та же колонка следующей строки
  expect(screen.getByRole('textbox', { name: 'Цена: Коронка циркониевая' })).toHaveFocus()
  await user.keyboard('9000')
  await user.type(screen.getByRole('textbox', { name: 'Срок: Коронка циркониевая' }), '5{Enter}')
  // Последняя строка — появилась новая и ждёт название
  expect(screen.getByRole('textbox', { name: 'Работа 3' })).toHaveFocus()
  await user.click(screen.getByRole('button', { name: 'Коронка циркониевая — выше' }))
  expect(names()).toEqual(['Коронка циркониевая', 'Коронка металлокерамическая', ''])
  await user.click(screen.getByRole('button', { name: 'Сохранить' }))
  expect(await toast('Прайс сохранён')).toBeInTheDocument()
  expect(lab.sent).toEqual([{ what: 'PUT prices', body: [
    { name: 'Коронка циркониевая', priceSom: 9000, per: 'UNIT', section: 'Коронки, виниры, вкладки', days: 5 }, { name: 'Коронка металлокерамическая', priceSom: 5500, per: 'UNIT', section: 'Коронки, виниры, вкладки' },
  ] }])
  // Сохранено: полосы больше нет, пустая строка ушла
  await waitForSlow(() => expect(screen.queryByText('Правки не сохранены')).toBeNull())
  expect(names()).toEqual(['Коронка циркониевая', 'Коронка металлокерамическая'])
})

test('Работы ортодонта: в готовом списке — сразу с этапами; в свой прайс добавляются одной кнопкой', async () => {
  const lab = fakeLab({ own: { prices: [labPrice('Коронка', 7000, 5, undefined, { section: 'Керамика' }), labPrice('Модель челюсти', 500, 1, undefined, { section: 'Керамика' })] } })
  const { user } = openLab('#/prices')
  await user.click(await screen.findByRole('button', { name: /^Работы для ортодонта/ }))
  // Модель уже есть — второй такой не будет
  expect(names()).toEqual(['Коронка', 'Модель челюсти', 'Пластинка съёмная', 'Расширитель с винтом', 'Капа-ретейнер', 'Ретейнер проволочный', 'Элайнеры (комплект)'])
  const plate = within(screen.getByRole('region', { name: 'Ортодонтия' })).getAllByRole('listitem')[0]!
  expect(plate).toHaveTextContent('4 этапа · за челюсть')
  expect(screen.queryByRole('button', { name: /^Работы для ортодонта/ })).toBeNull()
  await user.click(screen.getByRole('button', { name: 'Сохранить' }))
  expect(await toast('Прайс сохранён')).toBeInTheDocument()
  const prices = lab.sent[0]!.body as { name: string; per: string; stages?: { name: string; kind: string }[] }[]
  expect(prices.slice(0, 2).map((p) => p.stages)).toEqual([undefined, undefined])
  expect(prices[2]).toMatchObject({ name: 'Пластинка съёмная', per: 'JAW', section: 'Ортодонтия', stages: [{ name: 'Модель', kind: 'WORK' }, { name: 'Кламмеры и дуга' }, { name: 'Пластмасса и винт' }, { name: 'Полировка' }] })
})

test('Прайс без разделов им и остаётся: работы ортодонта встают в конец; уже есть своя — не предлагаем', async () => {
  fakeLab({ own: { prices: [labPrice('Коронка', 7000, 5)] } })
  const { user, view } = openLab('#/prices')
  await user.click(await screen.findByRole('button', { name: /^Работы для ортодонта/ }))
  expect(names().slice(0, 2)).toEqual(['Коронка', 'Пластинка съёмная'])
  expect(screen.queryByRole('region', { name: 'Ортодонтия' })).toBeNull()
  view.unmount()
  fakeLab({ own: { prices: [labPrice('Коронка', 7000, 5), labPrice('Пластинка с винтом', 4000)] } })
  openLab('#/prices')
  await screen.findByRole('textbox', { name: 'Работа 2' })
  expect(screen.queryByRole('button', { name: /^Работы для ортодонта/ })).toBeNull()
})

test('Правки прайса переживают переход в другой раздел; «Отменить правки» возвращает сохранённое', async () => {
  fakeLab({ own: { prices: [labPrice('Коронка', 7000, 5)] } })
  const { user } = openLab('#/prices')
  await user.type(await screen.findByRole('textbox', { name: 'Работа 1' }), ' на импланте')
  await user.click(labMenu().getByRole('link', { name: 'Касса' }))
  expect(await screen.findByRole('heading', { level: 1, name: 'Касса' })).toBeInTheDocument()
  await user.click(labMenu().getByRole('link', { name: 'О лаборатории' }))
  await user.click(await screen.findByRole('link', { name: 'Прайс' }))
  expect(await screen.findByRole('textbox', { name: 'Работа 1' })).toHaveValue('Коронка на импланте')
  await user.click(screen.getByRole('button', { name: 'Отменить правки' }))
  expect(names()).toEqual(['Коронка'])
  expect(screen.queryByRole('button', { name: 'Сохранить' })).toBeNull()
})

test('Ошибка сервера в прайсе — под своей строкой, даже если выше есть пустая; нет связи — словами', async () => {
  fakeLab({ own: { prices: [labPrice('Коронка', 7000), labPrice('Мост', 7000)] } })
  server.use(http.put('*/web/l/prices', () => HttpResponse.json({ status: 422, errors: [{ field: 'prices[1].name', message: 'Такая работа уже есть в прайсе' }] }, { status: 422 })))
  const { user } = openLab('#/prices')
  // Первую строку стёрли целиком: на сервер она не уйдёт, и номера строк сдвинутся
  await user.clear(await screen.findByRole('textbox', { name: 'Работа 1' }))
  await user.clear(screen.getByRole('textbox', { name: 'Цена: работа 1' }))
  await user.click(screen.getByRole('button', { name: 'Добавить работу' }))
  await user.keyboard('мост')
  await user.click(screen.getByRole('button', { name: 'Сохранить' }))
  const error = await screen.findByRole('alert')
  expect(error).toHaveTextContent('Такая работа уже есть в прайсе')
  expect(within(error.closest('li')!).getByRole('textbox', { name: 'Работа 3' })).toHaveValue('мост')
  server.use(http.put('*/web/l/prices', () => HttpResponse.error()))
  await user.click(screen.getByRole('button', { name: 'Сохранить' }))
  await waitForSlow(() => expect(screen.getByRole('alert')).toHaveTextContent('Нет связи'))
  // Написанное на месте
  expect(names()).toEqual(['', 'Мост', 'мост'])
})

test('Моя страница: чего не хватает — кнопками; без названия не открыть; открыли — ссылка, WhatsApp и QR', async () => {
  const lab = fakeLab({ own: { labName: undefined }, page: { name: undefined } })
  const { user } = openLab('#/page')
  const state = within(await screen.findByRole('region', { name: 'Страница пока закрыта' }))
  // Часы и рассказ о себе уже вписаны, но не сохранены
  expect(state.getByText('Заполнено на 29%')).toBeInTheDocument()
  expect(screen.getByLabelText('Часы работы')).toHaveValue('Пн–Сб, 9:00–18:00')
  await user.click(state.getByRole('button', { name: 'адрес' }))
  expect(screen.getByLabelText('Адрес')).toHaveFocus()
  await user.click(state.getByRole('button', { name: 'Открыть страницу' }))
  expect(screen.getByRole('alert')).toHaveTextContent('Сначала впишите название лаборатории.')
  expect(screen.getByLabelText(/^Название/)).toHaveFocus()
  await user.keyboard('Дент-Арт Проба')
  await choose(user, 'Город', 'Ош')
  expect(screen.getByLabelText('Рассказ о себе')).toHaveValue('Зуботехническая лаборатория в Оше. Клиника в любой момент видит по ссылке, что с её работой.')
  // Правки не сохранены — «Открыть страницу» сначала сохранит их
  await user.click(state.getByRole('button', { name: 'Открыть страницу' }))
  expect(within(await screen.findByRole('alertdialog')).getByText(/номер \+996 700 000 971 увидит каждый/)).toBeInTheDocument()
  await agree(user, 'Открыть')
  expect(await toast('Страница открыта — отправьте ссылку клиникам')).toBeInTheDocument()
  expect(lab.sent.map((s) => s.what)).toEqual(['PUT page', 'PUT published'])
  expect(lab.sent[0]!.body).toMatchObject({ name: 'Дент-Арт Проба', city: 'Ош', hours: 'Пн–Сб, 9:00–18:00' })
  const open = within(screen.getByRole('region', { name: 'Страница открыта' }))
  expect(open.getByRole('link', { name: /\/lab\/proba-lab$/ })).toHaveAttribute('href', `${window.location.origin}/lab/proba-lab`)
  const text = decodeURIComponent(open.getByRole('link', { name: 'Отправить в WhatsApp' }).getAttribute('href')!)
  expect(text).toContain(`лаборатории «Дент-Арт Проба»: ${window.location.origin}/lab/proba-lab`)
  await user.click(open.getByRole('button', { name: 'QR-код' }))
  expect(await open.findByRole('img', { name: 'QR-код' })).toBeInTheDocument()
  await user.click(open.getByRole('button', { name: 'Скрыть страницу' }))
  await agree(user, 'Скрыть')
  expect(await screen.findByRole('region', { name: 'Страница пока закрыта' })).toBeInTheDocument()
})

test('Правки страницы: сохранить; ошибка — под полем; скрытую командой открыть нельзя', async () => {
  const lab = fakeLab({ own: { page: 'proba-lab' }, page: { code: 'proba-lab', published: true } })
  const { user } = openLab('#/page')
  await user.type(await screen.findByLabelText('Instagram'), 'не логин')
  server.use(http.put('*/web/l/page', () => HttpResponse.json({ status: 422, errors: [{ field: 'instagram', message: 'Проверьте логин Instagram' }] }, { status: 422 }), { once: true }))
  await user.click(screen.getByRole('button', { name: 'Сохранить' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Проверьте логин Instagram')
  await user.clear(screen.getByLabelText(/^Instagram/))
  await user.type(screen.getByLabelText(/^Instagram/), 'dentart')
  expect(screen.queryByRole('alert')).toBeNull()
  await user.click(screen.getByRole('button', { name: 'Сохранить' }))
  expect(await toast('Сохранено — на странице уже новое')).toBeInTheDocument()
  expect(lab.sent).toEqual([{ what: 'PUT page', body: { name: 'Проба-Лаб', instagram: 'dentart' } }])
})

test('Страницу скрыла команда Tish: открыть её нельзя, ведём в помощь', async () => {
  fakeLab({ page: { code: 'proba-lab', published: true, blocked: true } })
  openLab('#/page')
  const state = within(await screen.findByRole('region', { name: 'Страницу скрыла команда Tish' }))
  expect(state.getByRole('link', { name: 'Помощь' })).toHaveAttribute('href', '#/help')
  expect(state.queryByRole('button', { name: /страницу/ })).toBeNull()
})

test('Фото работ: несколько сразу, порядок, подпись при выходе из поля, удаление с вопросом', async () => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => null)
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((cb) => cb(new Blob(['jpg'], { type: 'image/jpeg' })))
  // Второй файл — не картинка: остальные всё равно загрузятся
  vi.stubGlobal('createImageBitmap', vi.fn(async (file: File) => {
    if (file.name === 'note.heic') throw new Error('формат')
    return { width: 800, height: 600, close() {} }
  }))
  const lab = fakeLab({ page: { photos: [labPhoto(1, 'Цирконий')] } })
  const { user } = openLab('#/page')
  const file = (name: string) => new File(['x'], name, { type: 'image/jpeg' })
  await user.upload(await screen.findByLabelText(/Добавить фото/), [file('a.jpg'), file('note.heic'), file('b.jpg')])
  await waitForSlow(() => expect(lab.page.photos.map((p) => p.id)).toEqual([1, 2, 3]))
  await user.click(await screen.findByRole('button', { name: 'Фото 3 — раньше' }))
  await waitForSlow(() => expect(lab.page.photos.map((p) => p.id)).toEqual([1, 3, 2]))
  await waitForSlow(() => expect(screen.getByRole('button', { name: 'Фото 2 — раньше' })).toBeEnabled())
  await user.type(screen.getByLabelText('Подпись фото 2'), 'Мост')
  await user.tab()
  await waitForSlow(() => expect(lab.sent.at(-1)).toEqual({ what: 'PUT photo 3', body: 'Мост' }))
  // Просто прошли через поле — ничего не шлём
  const count = lab.sent.length
  await user.click(screen.getByLabelText('Подпись фото 1'))
  await user.tab()
  expect(lab.sent).toHaveLength(count)
  await user.click(screen.getByRole('button', { name: 'Фото 1 — удалить' }))
  await agree(user, 'Удалить')
  await waitForSlow(() => expect(lab.page.photos.map((p) => p.id)).toEqual([3, 2]))
})

test('Предпросмотр: закрытая страница с несохранёнными правками; ссылки наружу не уводят из кабинета', async () => {
  fakeLab({ own: { prices: [labPrice('Коронка циркониевая', 9000, 5)] } })
  const { user } = openLab('#/page')
  await user.type(await screen.findByLabelText('Адрес'), 'ул. Пробная, 12')
  await user.click(screen.getByRole('link', { name: 'Как её увидят' }))
  expect(await screen.findByText('Так страницу увидят клиники')).toBeInTheDocument()
  expect(screen.getByRole('heading', { level: 1, name: 'Проба-Лаб' })).toBeInTheDocument()
  expect(screen.getAllByText('ул. Пробная, 12').length).toBeGreaterThan(0)
  expect(plain(screen.getByRole('region', { name: 'Работы и цены' }).textContent!)).toContain('Коронка циркониевая5 дней9 000 сом')
  await user.click(screen.getByRole('link', { name: 'Добавить к себе' }))
  expect(localStorage.getItem('lab.invite')).toBeNull()
  await user.click(screen.getByRole('link', { name: 'Назад' }))
  expect(await screen.findByLabelText('Адрес')).toHaveValue('ул. Пробная, 12')
})

test('Прайс есть, страница открыта: клинике её отправляют из карточки; шаги «С чего начать» отмечены', async () => {
  fakeLab({ own: { clients: [labClient()], prices: [labPrice('Коронка', 7000)], page: 'proba-lab' } })
  const { user } = openLab('#/clinics/own/3')
  await user.click(await screen.findByRole('button', { name: /^Цены для клиники/ }))
  const link = screen.getByRole('link', { name: 'Отправить прайс' })
  const href = decodeURIComponent(link.getAttribute('href')!)
  expect(href).toContain('996700000973')
  expect(href).toContain(`Прайс и фото работ лаборатории «Проба-Лаб»: ${window.location.origin}/lab/proba-lab`)
  await user.click(labMenu().getByRole('link', { name: 'Сегодня' }))
  await labReady()
  const steps = within(await screen.findByRole('region', { name: 'С чего начать' }))
  const done = steps.getAllByRole('listitem').filter((li) => li.textContent!.includes('Сделано')).map((li) => within(li).getByRole('link').getAttribute('href'))
  expect(done).toEqual(['#/prices', '#/page', '#/settings'])
})
