import { render, screen, within } from '@testing-library/react'
import { useRef } from 'react'
import userEvent from '@testing-library/user-event'

import { me } from '../test/fixtures'
import { innerTabInHash, innerTabsOf, subsOf } from './nav'
import { NAV_TABS_KEY, NavSheet } from './NavSheet'
import { SUB_HINT_KEY } from './section'

/**
 * Вкладки внутри подраздела в листе подразделов (телефон, 2026-11-30, владелец: «может тут добавим возможность раскрыть
 * подвкладки?»): «⌄» у строки раскрывает вкладки, нажатие на вкладку — сразу туда (#/раздел/подраздел/вкладка).
 * Данные вымышленные.
 */

function phone() {
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('max-width: 760px'), addEventListener() {}, removeEventListener() {} }))
}

beforeEach(() => {
  phone()
  localStorage.setItem(SUB_HINT_KEY, 'seen')
})

afterEach(() => {
  localStorage.clear()
  vi.unstubAllGlobals()
  window.history.replaceState(null, '', '/')
})

const sheetOf = (title: string) => screen.getByRole('menu', { name: `Подразделы: ${title}` })
const tabsOf = (sheet: HTMLElement, name: string) => within(sheet).queryByRole('group', { name: `Вкладки: ${name}` })

/**
 * Лист строками (без плиток — «Настройки» и «Клиника», UI v2 на компьютере): «⌄» у строки раскрывает вкладки. Сам лист —
 * напрямую, с «Позвать снова» как подразделом со вкладками (у «Пациентов» в приложении с 2026-12-10 — плитки).
 */
function Sheet({ hash, onPick = () => {} }: { hash: string; onPick?: (sub: string, tab?: string | null) => void }) {
  const card = useRef<HTMLDivElement>(null)
  window.history.replaceState(null, '', `/${hash}`)
  const subs = subsOf('patients', me)
  return (
    <NavSheet section={{ key: 'patients', title: 'Пациенты' }} subs={subs} active="comeback" remembered={false} current counts={{}}
      card={card} onPick={onPick} onClose={() => {}}
      innerOf={(sub) => {
        const at = innerTabInHash('patients', sub)
        return { tabs: innerTabsOf('patients', sub, me, { active: at }), at }
      }} />
  )
}

test('строки: открытый подраздел раскрыт, открытая вкладка подсвечена; вкладка — сразу на неё', async () => {
  const onPick = vi.fn()
  render(<Sheet hash="#/patients/comeback/debt" onPick={onPick} />)
  const sheet = sheetOf('Пациенты')
  const expand = within(sheet).getByRole('button', { name: 'Показать вкладки: Позвать снова' })
  expect(expand).toHaveAttribute('aria-expanded', 'true')
  const group = tabsOf(sheet, 'Позвать снова')!
  expect(within(group).getByRole('menuitem', { name: 'Долг' })).toHaveAttribute('aria-current', 'page')
  expect(within(group).getByRole('menuitem', { name: 'Отменили' })).toHaveAttribute('href', '#/patients/comeback/cancelled')
  // У других подразделов вкладок нет — и «⌄» нет
  expect(within(sheet).getAllByRole('button', { name: /^Показать вкладки/ })).toHaveLength(1)
  await userEvent.click(within(group).getByRole('menuitem', { name: 'Отменили' }))
  expect(onPick).toHaveBeenCalledWith('comeback', 'cancelled')
})

test('строки: «⌄» сворачивает и раскрывает вкладки; выбор помнится на устройстве; →/← с клавиатуры', async () => {
  render(<Sheet hash="#/patients/comeback/all" />)
  const sheet = sheetOf('Пациенты')
  const expand = within(sheet).getByRole('button', { name: 'Показать вкладки: Позвать снова' })
  await userEvent.click(expand)
  expect(expand).toHaveAttribute('aria-expanded', 'false')
  expect(tabsOf(sheet, 'Позвать снова')).not.toBeInTheDocument()
  expect(JSON.parse(localStorage.getItem(NAV_TABS_KEY)!)).toEqual({ 'patients/comeback': false })
  const row = within(sheet).getByRole('menuitem', { name: /^Позвать снова/ })
  row.focus()
  await userEvent.keyboard('{ArrowRight}')
  expect(tabsOf(sheet, 'Позвать снова')).toBeInTheDocument()
  await userEvent.keyboard('{ArrowLeft}')
  expect(tabsOf(sheet, 'Позвать снова')).not.toBeInTheDocument()
})

test('вкладки — по тем же правам, что на страницах: роль, ассистент, частная практика', () => {
  const titles = (...a: Parameters<typeof innerTabsOf>) => innerTabsOf(...a).map((t) => t.key)
  // Руководитель — все вкладки
  expect(titles('settings', 'attract', me)).toEqual(['sources', 'promo', 'referral', 'birthdays', 'comeback-auto', 'second-opinion', 'cashback', 'patient-news'])
  // Врач без руководства — только свои: «Откуда узнают» и «Промокоды»; «Сообщения пациентам» — не его
  const doctor = { ...me, admin: false }
  expect(titles('settings', 'attract', doctor)).toEqual(['sources', 'promo'])
  // «Интеграции» (2026-12-12): врачу — список, Instagram, сайт и карты; WhatsApp клиники — руководителю
  expect(titles('settings', 'integrations', doctor)).toEqual(['overview', 'instagram', 'site-widget', 'maps'])
  expect(titles('settings', 'integrations', me)).toEqual(['overview', 'whatsapp', 'bank', 'instagram', 'site-widget', 'maps'])
  expect(titles('settings', 'messages', doctor)).toEqual([])
  // Ассистенту: у «Привлечения» одна вкладка — раскрывать нечего; «Позвать снова» у него нет (у него «Профосмотр»)
  const assistant: typeof me = { ...me, admin: false, doctorId: undefined, assistantOf: [1] }
  expect(titles('settings', 'attract', assistant)).toEqual([])
  expect(titles('patients', 'comeback', assistant)).toEqual([])
  expect(titles('patients', 'comeback', me)).toHaveLength(8)
  // Частная практика: без «Скидок» и «Правки приёмов»; открытая по ссылке — на месте
  expect(titles('settings', 'patients', me, { lean: 'solo' })).toEqual([])
  expect(titles('settings', 'patients', me, { lean: 'solo', active: 'discounts' })).toEqual(['tags', 'discounts'])
  expect(titles('settings', 'visits', me, { lean: 'solo' })).toEqual(['visit-templates', 'plan-templates', 'protocols', 'visit-checklist'])
  // Рабочее время — три вида; у остальных подразделов вкладок нет
  expect(titles('clinic', 'hours', me)).toEqual(['template', 'week', 'timeoff'])
  expect(titles('cash', 'money', me)).toEqual([])
})

test('открытая вкладка по адресу; «Рабочее время» — и по старым #/clinic/shifts, #/clinic/timeoff', () => {
  window.location.hash = '/settings/messages/debt'
  expect(innerTabInHash('settings', 'messages')).toBe('debt')
  expect(innerTabInHash('settings', 'attract')).toBeUndefined()
  window.location.hash = '/patients/comeback'
  expect(innerTabInHash('patients', 'comeback')).toBeNull()
  window.location.hash = '/clinic/shifts'
  expect(innerTabInHash('clinic', 'hours')).toBe('week')
  window.location.hash = '/clinic/timeoff'
  expect(innerTabInHash('clinic', 'hours')).toBe('timeoff')
  window.location.hash = '/clinic/hours/d12'
  expect(innerTabInHash('clinic', 'hours')).toBeNull()
  window.location.hash = '/schedule'
  expect(innerTabInHash('clinic', 'hours')).toBeUndefined()
})
