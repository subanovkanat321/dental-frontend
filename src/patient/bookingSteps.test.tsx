import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import type { Schemas } from '../api/client'
import { addDays, slotInstant, todayIn } from '../lib/time'
import { translator } from './i18n'
import { SlotGrid } from './SlotPicker'
import { BookingWizard, type WizardService } from './Wizard'

/**
 * Шаги «Услуга» и «Время» пошаговой записи (общие для Mini App и записи на сайте): разделы прайса, осмотр первым, цены «от»;
 * переключатель «Утро · День · Вечер», только свободное время. Клиника, врачи и услуги — вымышленные.
 */
type Slots = Schemas['BookingViewsSlots']

const t = translator('ru')
const day = addDays(todayIn(), 1)
const at = (h: number, m = 0) => slotInstant(day, h * 60 + m)

const svc = (id: number, name: string, group: WizardService['group'], priceSom?: number): Schemas['WebBookingServiceService'] =>
  ({ id, name, durationMinutes: 30, priceSom, group })

/** «Записаться снова» к врачу — без шага «Причина визита»: сразу «Услуга». */
function wizard(services: WizardService[]) {
  return render(
    <BookingWizard t={t} lang="ru" services={services} doctors={[{ id: 1, fullName: 'Айгерим Садыкова' }]} length={14} initialDoctor={1}
      loadFreeDays={() => Promise.resolve([day])} loadSlots={() => Promise.resolve({ workingDay: true, starts: [], taken: [], breaks: [] })}
      noneSoon="—" errorText={() => 'ошибка'} contacts={() => null} />,
  )
}

/** Карточки услуг на экране — по порядку, названием. */
const cards = () => screen.getAllByRole('button').filter((b) => b.classList.contains('service')).map((b) => b.querySelector('strong')?.textContent)

const MANY: WizardService[] = [
  svc(1, 'Лечение кариеса', 'THERAPY', 2500),
  svc(2, 'Пломба', 'THERAPY', 3000),
  svc(3, 'Лечение каналов', 'THERAPY'),
  svc(4, 'Профессиональная чистка', 'HYGIENE', 2000),
  svc(5, 'Удаление зуба', 'SURGERY', 1500),
  svc(6, 'Консультация хирурга', 'SURGERY', 0),
  svc(7, 'Брекеты', 'ORTHODONTICS'),
  svc(8, 'Элайнеры', 'ORTHODONTICS'),
  svc(9, 'Первичный осмотр', 'EXAM', 500),
]

test('услуг много: осмотр первым и выделен; раздел из одной услуги — сразу услуга; у разделов — цена «от»', async () => {
  const user = userEvent.setup()
  wizard(MANY)
  expect(await screen.findByRole('heading', { name: 'Выберите услугу' })).toBeInTheDocument()
  // Осмотр (раздел EXAM из одной услуги) — первой строкой, с подсказкой; «Профилактика и гигиена» из одной услуги — тоже сразу
  expect(cards()).toEqual(['Первичный осмотр', 'Профессиональная чистка'])
  const tip = screen.getByText('Не знаете, что выбрать? Начните с осмотра')
  expect(tip.parentElement).toContainElement(screen.getByRole('button', { name: /Первичный осмотр/ }))
  const cleaning = screen.getByRole('button', { name: /Профессиональная чистка/ })
  expect(cleaning).toHaveTextContent(/Профилактика и гигиена/)
  expect(cleaning).toHaveTextContent(/30 мин/)
  expect(cleaning).toHaveTextContent(/от 2\s000 сом/)
  // Разделы: цена «от» самой дешёвой; 0 — «бесплатно»; цен нет — без подсказки
  expect(screen.getByRole('button', { name: /^Терапия/ })).toHaveTextContent(/от 2\s500 сом/)
  expect(screen.getByRole('button', { name: /^Хирургия/ })).toHaveTextContent(/бесплатно/)
  expect(screen.getByRole('button', { name: /^Ортодонтия/ })).not.toHaveTextContent(/от|бесплатно/)
  // Порядок: осмотр — раньше всех разделов
  const order = screen.getAllByRole('button').map((b) => b.textContent ?? '')
  expect(order.findIndex((x) => x.includes('Первичный осмотр'))).toBeLessThan(order.findIndex((x) => x.startsWith('Терапия')))
  // Раздел раскрывается; выбор услуги — к следующему шагу
  await user.click(screen.getByRole('button', { name: /^Терапия/ }))
  expect(within(screen.getByRole('group', { name: 'Терапия' })).getByRole('button', { name: /Пломба.*от 3\s000 сом/ })).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: /Профессиональная чистка/ }))
  expect(await screen.findByRole('heading', { name: 'Выберите дату' })).toBeInTheDocument()
})

test('поиск — по всем услугам, и внутри свёрнутых разделов', async () => {
  const user = userEvent.setup()
  wizard(MANY)
  await user.type(await screen.findByRole('searchbox', { name: 'Найти услугу' }), 'лечение')
  expect(cards()).toEqual(['Лечение кариеса', 'Лечение каналов'])
  await user.clear(screen.getByRole('searchbox'))
  await user.type(screen.getByRole('searchbox'), 'брек')
  expect(cards()).toEqual(['Брекеты'])
})

test('услуг шесть и меньше — без разделов, одним списком; осмотр первым', async () => {
  wizard([svc(1, 'Лечение кариеса', 'THERAPY', 2500), svc(2, 'Пломба', 'THERAPY', 3000), svc(5, 'Удаление зуба', 'SURGERY', 1500),
    svc(9, 'Консультация', 'EXAM', 0)])
  expect(await screen.findByRole('heading', { name: 'Выберите услугу' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { expanded: false })).toBeNull()
  expect(cards()).toEqual(['Консультация', 'Лечение кариеса', 'Пломба', 'Удаление зуба'])
  expect(screen.getByRole('button', { name: /Консультация/ })).toHaveTextContent(/бесплатно/)
  expect(screen.getByText('Не знаете, что выбрать? Начните с осмотра')).toBeInTheDocument()
})

function grid(slots: Slots, onPick = vi.fn()) {
  render(<SlotGrid t={t} lang="ru" slots={slots} chosen="" onPick={onPick} empty="Нет времени" />)
  return screen.getByRole('group', { name: 'Свободное время' })
}

/** Утро занято целиком, днём 6 окон, вечером 4 — всего 10 свободных. */
const BUSY_MORNING: Slots = {
  workingDay: true, breaks: [],
  taken: [at(9), at(9, 30), at(10), at(11)],
  starts: [at(13), at(13, 30), at(14), at(14, 30), at(15), at(16), at(17), at(17, 30), at(18), at(18, 30)],
}

test('время: переключатель частей дня — сначала первая со свободным, без свободного — «нет времени»; занятого нет', async () => {
  const user = userEvent.setup()
  const onPick = vi.fn()
  const slots = grid(BUSY_MORNING, onPick)
  const parts = within(slots).getByRole('radiogroup', { name: 'Часть дня' })
  expect(within(parts).getAllByRole('radio').map((r) => r.textContent)).toEqual(['Утронет времени', 'День', 'Вечер'])
  expect(within(parts).getByRole('radio', { name: 'Утро — нет времени' })).toBeDisabled()
  expect(within(parts).getByRole('radio', { name: 'День' })).toBeChecked()
  // Видна только выбранная часть; занятое (9:00, 10:00) не рисуем вовсе
  expect(within(slots).getAllByRole('button', { pressed: false }).map((b) => b.textContent)).toEqual(['13:00', '13:30', '14:00', '14:30', '15:00', '16:00'])
  expect(within(slots).queryByRole('button', { name: /09:00|10:00/ })).toBeNull()
  expect(within(slots).queryByText(/занято/)).toBeNull()
  await user.click(within(parts).getByRole('radio', { name: 'Вечер' }))
  expect(within(slots).getAllByRole('button', { pressed: false }).map((b) => b.textContent)).toEqual(['17:00', '17:30', '18:00', '18:30'])
  await user.click(within(slots).getByRole('button', { name: '18:00' }))
  expect(onPick).toHaveBeenCalledWith('18:00')
})

test('время: стрелки в переключателе — к соседней части со свободным временем, фокус следует', async () => {
  const user = userEvent.setup()
  const slots = grid(BUSY_MORNING)
  const day = within(slots).getByRole('radio', { name: 'День' })
  expect(day).toHaveAttribute('tabindex', '0')
  day.focus()
  await user.keyboard('{ArrowRight}')
  expect(within(slots).getByRole('radio', { name: 'Вечер' })).toBeChecked()
  expect(within(slots).getByRole('radio', { name: 'Вечер' })).toHaveFocus()
  // Утро без времени пропускаем: влево от «Дня» — по кругу к «Вечеру»
  await user.keyboard('{ArrowLeft}{ArrowLeft}')
  expect(within(slots).getByRole('radio', { name: 'Вечер' })).toBeChecked()
})

test('время: окон восемь и меньше — без переключателя, всё сразу', () => {
  const slots = grid({ workingDay: true, breaks: [], taken: [at(12)], starts: [at(9), at(10), at(13), at(14), at(15), at(17), at(18), at(19)] })
  expect(within(slots).queryByRole('radiogroup')).toBeNull()
  expect(within(slots).getAllByRole('heading').map((h) => h.textContent)).toEqual(['Утро', 'День', 'Вечер'])
  expect(within(slots).getAllByRole('button')).toHaveLength(8)
})
