import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

import { ageYears } from '../lib/age'
import { useBack } from '../lib/back'
import { useClosingGuard } from '../lib/unsaved'

import { useSwipeDown } from './useSwipeDown'
import { Wheel } from './Wheel'
import { nearestEnabled, type WheelItem } from './wheelItems'
import './timeinput.css'

type Locale = 'ru' | 'ky'
const TEXT: Record<Locale, { day: string; month: string; year: string; done: string; clear: string; close: string }> = {
  ru: { day: 'День', month: 'Месяц', year: 'Год', done: 'Готово', clear: 'Очистить', close: 'Закрыть без изменений' },
  ky: { day: 'Күн', month: 'Ай', year: 'Жыл', done: 'Даяр', clear: 'Тазалоо', close: 'Өзгөртпөй жабуу' },
}

const pad = (n: number) => String(n).padStart(2, '0')
const iso = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`
/** Дней в месяце (1…12): февраль високосного года — 29. */
const daysIn = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate()
/**
 * Месяцы так, как их читают рядом с числом: «15 марта 1990» (по-кыргызски — «март»). Своим списком, а не из Intl:
 * названия не зависят от того, какие языки знает браузер телефона.
 */
const MONTHS: Record<Locale, string[]> = {
  ru: ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'],
  ky: ['январь', 'февраль', 'март', 'апрель', 'май', 'июнь', 'июль', 'август', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь'],
}

/** С чего начать, когда даты ещё нет: большинству взрослых пациентов до своего года отсюда ближе всего. */
const START = '1990-01-01'

/**
 * Дата рождения барабанами — лист снизу на телефоне и планшете (владелец, 2027-01-02, по снимку: три колёсика и кнопка).
 * День · месяц · год (layout/Wheel — тот же барабан, что у времени), рядом с названием — возраст: по нему сразу видно,
 * что год выбран не тот. День и месяц идут по кругу (за «31» снова «1»), год — от min до max. Будущих дней нет: в
 * нынешнем году лишние месяцы и дни бледные, барабан на них не останавливается. Дней — сколько в месяце (в феврале 28
 * или 29); выбрали «31», а месяц короче — встаёт последний день, вернули длинный месяц — снова «31».
 *
 * «Готово» — применить; «✕», нажать мимо, потянуть шапку вниз, «назад» или Esc — без изменений. Сами барабаны лист не
 * тянут (`data-no-sheet-swipe`): палец вниз по барабану — это прокрутка, а не «закрыть».
 */
export function BirthWheels({ value, onPick, onClose, label, ageText, locale = 'ru', min, max }: {
  /** 'ГГГГ-ММ-ДД' или '' */
  value: string
  /** Выбрали дату ('' — «Очистить»). Лист после этого закрывает тот, кто его открыл */
  onPick: (value: string) => void
  onClose: () => void
  /** Название поля — заголовок листа */
  label: string
  ageText: (years: number) => string
  locale?: Locale
  min: string
  max: string
}) {
  const t = TEXT[locale]
  const pop = useRef<HTMLDivElement>(null)
  /** Что выбрали руками. На барабанах — оно же, подогнанное под месяц и под min/max */
  const [picked, setPicked] = useState(() => {
    const start = value || (START < min ? min : START > max ? max : START)
    const [y = 1990, m = 1, d = 1] = start.split('-').map(Number)
    return { y, m, d }
  })

  const minYear = Number(min.slice(0, 4))
  const maxYear = Number(max.slice(0, 4))
  const y = Math.min(Math.max(picked.y, minYear), maxYear)
  const years: WheelItem[] = Array.from({ length: maxYear - minYear + 1 }, (_, i) => ({ value: String(minYear + i) }))
  const months: WheelItem[] = MONTHS[locale].map((name, i) => ({ value: String(i + 1), label: name, disabled: iso(y, i + 1, daysIn(y, i + 1)) < min || iso(y, i + 1, 1) > max }))
  const m = Math.max(nearestEnabled(months, picked.m - 1), 0) + 1
  const days: WheelItem[] = Array.from({ length: daysIn(y, m) }, (_, i) => ({ value: String(i + 1), disabled: iso(y, m, i + 1) < min || iso(y, m, i + 1) > max }))
  const d = Math.max(nearestEnabled(days, Math.min(picked.d, days.length) - 1), 0) + 1
  const date = iso(y, m, d)
  const age = ageYears(date, max)

  useBack(onClose)
  useSwipeDown(pop, onClose)
  useClosingGuard(true)
  // Клавиатуре и читалке экрана — сразу первый барабан
  useEffect(() => {
    pop.current?.querySelector<HTMLElement>('[role=listbox]')?.focus({ preventScroll: true })
  }, [])

  const done = () => onPick(date)

  return createPortal(
    <div className="ui-select-backdrop" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={pop} role="dialog" aria-modal="true" aria-label={label} className="ti-pop sheet bw-pop"
        onKeyDown={(e) => {
          if (e.key !== 'Escape') return
          e.preventDefault()
          e.stopPropagation()
          onClose()
        }}>
        <div className="ui-select-head ti-head" data-sheet-grip="">
          <p className="ui-select-title">{label}</p>
          {age != null && <span className="bw-age num" aria-live="polite">{ageText(age)}</span>}
          <button type="button" className="ui-select-close" aria-label={t.close} onClick={onClose}>✕</button>
        </div>
        <div className="ti-wheels bw-wheels" data-no-sheet-swipe="">
          <Wheel loop label={t.day} items={days} value={String(d)} onChange={(v) => setPicked((p) => ({ ...p, d: Number(v) }))} onEnter={done} />
          <Wheel loop label={t.month} items={months} value={String(m)} onChange={(v) => setPicked((p) => ({ ...p, m: Number(v) }))} onEnter={done} />
          <Wheel label={t.year} items={years} value={String(y)} onChange={(v) => setPicked((p) => ({ ...p, y: Number(v) }))} onEnter={done} />
        </div>
        <div className="ti-actions">
          {value && <button type="button" className="btn" onClick={() => onPick('')}>{t.clear}</button>}
          <button type="button" className="btn primary" onClick={done}>{t.done}</button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
