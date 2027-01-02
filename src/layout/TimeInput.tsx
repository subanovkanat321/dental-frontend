import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

import { focusNext } from '../lib/advance'
import { useBack } from '../lib/back'
import { parseTime } from '../lib/time'
import { holdVerticalSwipes } from '../lib/telegram'
import { useClosingGuard } from '../lib/unsaved'

import { useSwipeDown } from './useSwipeDown'
import { Wheel } from './Wheel'
import { nearestEnabled } from './wheelItems'
import './timeinput.css'

const pad = (n: number) => String(n).padStart(2, '0')
const ALL_HOURS = Array.from({ length: 24 }, (_, h) => h)
/** Без часов работы (`hours`) — обычный день клиники: 07…21. */
const DEFAULT_HOURS = { from: 7, to: 21 }

/** Часы диапазона по порядку смены: 8–19 → 8…19; ночная смена 18–7 (from > to) → 18…23, 0…7. */
function hoursOf({ from, to }: { from: number; to: number }): number[] {
  return from <= to ? ALL_HOURS.filter((h) => h >= from && h <= to) : [...ALL_HOURS.filter((h) => h >= from), ...ALL_HOURS.filter((h) => h <= to)]
}

const TEXT = {
  ru: { pick: 'Выбор времени', pickFor: 'выбор времени', close: 'Закрыть без изменений', free: 'Свободно', or: 'Или выберите время', time: 'Время', more: 'Другие часы', hour: 'Час', minute: 'Минуты', clear: 'Очистить', done: 'Готово', empty: 'чч:мм' },
  ky: { pick: 'Убакыт тандоо', pickFor: 'убакыт тандоо', close: 'Өзгөртпөй жабуу', free: 'Бош убакыт', or: 'Же убакытты тандаңыз', time: 'Убакыт', more: 'Башка сааттар', hour: 'Саат', minute: 'Мүнөт', clear: 'Тазалоо', done: 'Даяр', empty: 'сс:мм' },
}

/** Палец, а не мышь: поле только для чтения (без экранной клавиатуры), выбор — в листе снизу. */
const TOUCH = '(pointer: coarse)'
const isTouch = () => typeof window.matchMedia === 'function' && window.matchMedia(TOUCH).matches

/**
 * Поле времени CRM вместо `<input type="time">`. Системное колесо iPhone в Telegram закрывало Mini App
 * (прокрутка вниз = свайп «закрыть»), поэтому колесо своё (владелец 2026-12-02: «как в будильнике iPhone»):
 * - сверху крупно выбранное время; есть свободное время врача (`free`) — строка «Свободно»: нажал — выбрано и закрыто;
 * - два барабана (layout/Wheel): «Час» — рабочие часы (`hours`, без него 07…21; ночная смена по порядку смены),
 *   «Другие часы» — все 24 (время вне рабочих часов — сразу все); «Минуты» — по шагу `step` (5 → 00, 05 … 55;
 *   15 → четверти). Минута, набранная цифрами не по шагу (12:47), тоже есть на барабане. Вне `min`/`max` —
 *   бледные, барабан на них не останавливается;
 * - «Готово» — применить время барабанов; «✕», потянуть шапку вниз (телефон), нажать мимо или Esc — без изменений.
 *
 * Компьютер: панель под полем, время можно и набрать цифрами («1530», «15:30»). Телефон (палец): поле без
 * клавиатуры, панель — лист снизу. Telegram: пока панель открыта, свайп окна выключен (holdVerticalSwipes,
 * Bot API 7.7) и Telegram спросит «закрыть?» (enableClosingConfirmation) — прокрутка барабана не закроет Mini App.
 *
 * Клавиатура: ↓ в поле — открыть панель; в барабане ↑/↓ — на шаг, Tab — к минутам; Enter — «Готово»; Esc — закрыть.
 */
export function TimeInput({ value, onChange, step = 5, min, max, hours, free, disabled, required, clearable = false, locale = 'ru', name, id, className, ...aria }: {
  /** 'HH:MM' (или 'HH:MM:SS' — секунды не показываем); '' — пусто */
  value: string
  onChange: (value: string) => void
  /** Шаг минут на барабане (не меньше 5): 5 → 00, 05 … 55; 15 → 00, 15, 30, 45. Набрать цифрами можно любую минуту */
  step?: number
  /** 'HH:MM' — раньше выбрать нельзя */
  min?: string
  /** 'HH:MM' — позже выбрать нельзя */
  max?: string
  /**
   * Рабочие часы — их барабан показывает сразу, остальные — по «Другие часы». Оба включительно:
   * { from: 8, to: 19 } → 8…19; ночная смена — from > to: { from: 18, to: 7 } → 18…23 и 0…7.
   * Без него — 7…21. Часы врача из /api/slots — `workHours` (lib/time).
   */
  hours?: { from: number; to: number }
  /** Свободные начала 'HH:MM' (например, у врача в этот день) — строка «Свободно» сверху панели */
  free?: string[]
  disabled?: boolean
  required?: boolean
  /** Время можно и убрать — «Очистить» в панели: на телефоне поле только для чтения, стереть в нём нечем */
  clearable?: boolean
  locale?: keyof typeof TEXT
  name?: string
  id?: string
  className?: string
  'aria-label'?: string
}) {
  const tr = TEXT[locale]
  const shown = value.slice(0, 5)
  const [draft, setDraft] = useState<string | null>(null)
  const [open, setOpen] = useState(false)
  const [sheet, setSheet] = useState(false)
  const [hour, setHour] = useState<string | null>(null)
  const [minute, setMinute] = useState<string | null>(null)
  const [allHours, setAllHours] = useState(false)
  const [place, setPlace] = useState<{ left: number; top?: number; bottom?: number } | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const pop = useRef<HTMLDivElement>(null)
  const panelId = useId()
  const touch = isTouch()

  const unit = Math.max(step, 5)
  const minutes = Array.from({ length: Math.ceil(60 / unit) }, (_, i) => i * unit).filter((m) => m < 60).map(pad)
  const allowed = (t: string) => (!min || t >= min.slice(0, 5)) && (!max || t <= max.slice(0, 5))
  const hourAllowed = (h: string) => minutes.some((m) => allowed(`${h}:${m}`))
  const work = hoursOf(hours ?? DEFAULT_HOURS).map(pad)
  const hourItems = (allHours ? ALL_HOURS.map(pad) : work).map((h) => ({ value: h, disabled: !hourAllowed(h) }))
  // Минута не по шагу (набрали 12:47) — тоже на барабане, на своём месте
  const own = shown.slice(3, 5)
  const minuteList = own && !minutes.includes(own) ? [...minutes, own].sort() : minutes
  const minuteItems = minuteList.map((m) => ({ value: m, disabled: !hour || !allowed(`${hour}:${m}`) }))
  /** Минута для «Готово»: выбранная, а не подходит к часу (min/max) — ближайшая подходящая. */
  const at = minuteList.indexOf(minute ?? '')
  const near = hour ? nearestEnabled(minuteItems, at >= 0 ? at : 0) : -1
  const doneMinute = near >= 0 ? minuteList[near]! : null
  const freeTimes = (free ?? []).map((t) => t.slice(0, 5)).filter(allowed)

  const close = (refocus = true) => {
    setOpen(false)
    if (refocus && !touch) input.current?.focus()
  }
  useBack(open ? () => close() : null)
  useSwipeDown(pop, open && sheet ? () => close(false) : null)
  useClosingGuard(open)
  useEffect(() => (open ? holdVerticalSwipes() : undefined), [open])

  const show = (focusInside = false) => {
    if (disabled || open) return
    // Пусто — первое свободное, иначе первый доступный рабочий час (барабану нужна строка по центру)
    const start = shown || freeTimes[0] || ''
    const h = start ? start.slice(0, 2) : (work.find(hourAllowed) ?? ALL_HOURS.map(pad).find(hourAllowed) ?? null)
    setHour(h)
    setMinute(start ? start.slice(3, 5) : null)
    // Время вне рабочих часов (или рабочие все закрыты min/max) — сразу все часы
    setAllHours(h != null ? !work.includes(h) : true)
    setSheet(touch)
    setOpen(true)
    if (focusInside || touch) requestAnimationFrame(() => focusWheel(0))
  }
  const focusWheel = (i: number) => pop.current?.querySelectorAll<HTMLElement>('[role=listbox]')[i]?.focus({ preventScroll: true })
  const commit = (t: string) => {
    setDraft(null)
    if (t !== shown) onChange(t)
  }
  /** Выбрано время — применить, закрыть и (в форме с data-advance) перейти к следующему полю. */
  const finish = (t: string) => {
    const before = document.activeElement
    commit(t)
    // Форма сама перевела фокус дальше (например, на «Записать» в «Новой записи») — не перебиваем
    const after = document.activeElement
    const moved = after !== before && after !== document.body && !pop.current?.contains(after)
    close(!moved)
    if (!moved) focusNext(input.current)
  }
  const done = () => {
    if (hour && doneMinute) finish(`${hour}:${doneMinute}`)
  }

  // Компьютер: под полем (не влезает — над ним, нигде не влезает — сдвинута вверх, чтобы уместилась), едет за полем при прокрутке
  useLayoutEffect(() => {
    if (!open || sheet) return
    const update = () => {
      const r = input.current?.getBoundingClientRect()
      if (!r) return
      const left = Math.max(8, Math.min(r.left, window.innerWidth - 300 - 8))
      const below = window.innerHeight - r.bottom - 12
      const need = pop.current?.offsetHeight || 380
      const above = r.top - 12
      // Не влезает ни под полем, ни над ним (низкое окно, поле посередине модалки) — поднять панель, чтобы колесо было видно
      // целиком: раньше она открывалась вниз и низ колеса уходил за край экрана (2026-12-03)
      setPlace(below >= need ? { left, top: r.bottom + 6 }
        : above >= need ? { left, bottom: window.innerHeight - r.top + 6 }
        : { left, top: Math.max(8, window.innerHeight - need - 8) })
    }
    update()
    window.addEventListener('scroll', update, true)
    window.addEventListener('resize', update)
    // Свободные слоты приходят позже — панель вырастает: пересчитать место
    const grow = typeof ResizeObserver === 'function' && pop.current ? new ResizeObserver(update) : null
    if (grow && pop.current) grow.observe(pop.current)
    return () => {
      window.removeEventListener('scroll', update, true)
      window.removeEventListener('resize', update)
      grow?.disconnect()
    }
  }, [open, sheet])

  // Нажали мимо поля и панели — закрыть
  useEffect(() => {
    if (!open) return
    const outside = (e: PointerEvent) => {
      const target = e.target as Node
      if (!pop.current?.contains(target) && !input.current?.parentElement?.contains(target)) close(false)
    }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  })

  const onPanelKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      close()
    }
  }

  const panel = (
    <div ref={pop} id={panelId} role="dialog" aria-modal={sheet || undefined} aria-label={aria['aria-label'] ? `${aria['aria-label']}: ${tr.pickFor}` : tr.pick}
      className={`ti-pop${sheet ? ' sheet' : ''}`} onKeyDown={onPanelKey}
      style={sheet || !place ? undefined : { left: place.left, top: place.top, bottom: place.bottom }}>
      {/* Шапка — как у листа Select: время крупно и «✕» (закрыть без изменений); потянуть лист вниз — тоже закрыть (useSwipeDown) */}
      <div className="ui-select-head ti-head" data-sheet-grip="">
        <span className="ti-preview num" aria-live="polite">{hour ?? '––'}:{doneMinute ?? '––'}</span>
        <button type="button" className="ui-select-close" aria-label={tr.close} onClick={() => close(!sheet)}>✕</button>
      </div>
      {freeTimes.length > 0 && (
        <>
          <span className="ti-label" id={`${panelId}-f`}>{tr.free}</span>
          <div className="ti-free" role="group" aria-labelledby={`${panelId}-f`}>
            {freeTimes.map((t) => (
              <button key={t} type="button" className="ti-chip num" aria-pressed={t === shown} onClick={() => finish(t)}>{t}</button>
            ))}
          </div>
        </>
      )}
      <div className="ti-label-row">
        <span className="ti-label">{freeTimes.length > 0 ? tr.or : tr.time}</span>
        {!allHours && <button type="button" className="link ti-more" onClick={() => setAllHours(true)}>{tr.more}</button>}
      </div>
      {/* Палец вниз по барабану на первой строке («00» минут) — прокрутка, а не «закрыть лист»: лист тянут за шапку */}
      <div className="ti-wheels" data-no-sheet-swipe="">
        <Wheel label={tr.hour} items={hourItems} value={hour} onChange={setHour} onEnter={done} />
        <span className="ti-colon" aria-hidden="true">:</span>
        <Wheel label={tr.minute} items={minuteItems} value={doneMinute} onChange={setMinute} onEnter={done} />
      </div>
      <div className="ti-actions">
        {clearable && shown && <button type="button" className="btn" onClick={() => { commit(''); close() }}>{tr.clear}</button>}
        <button type="button" className="btn primary" disabled={!hour || !doneMinute} onClick={done}>{tr.done}</button>
      </div>
    </div>
  )

  return (
    <span className={['time-input', disabled ? 'disabled' : '', className].filter(Boolean).join(' ')}>
      <svg className="ti-ico" aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6"><circle cx="10" cy="10" r="7.2" /><path d="M10 6v4.2l2.8 1.8" /></svg>
      <input ref={input} id={id} name={name} type="text" inputMode="numeric" autoComplete="off" placeholder={tr.empty} maxLength={5}
        className="num" value={draft ?? shown} required={required} disabled={disabled} readOnly={touch}
        aria-label={aria['aria-label']} aria-haspopup="dialog" aria-expanded={open} aria-controls={open ? panelId : undefined}
        onClick={() => show()}
        onChange={(e) => {
          const text = e.target.value
          setDraft(text)
          if (text === '') onChange('')
          else {
            const t = parseTime(text)
            if (t) onChange(t)
          }
        }}
        onBlur={() => {
          // Ушли с недописанным — показываем последнее верное значение
          if (draft != null) {
            const t = parseTime(draft)
            if (t) commit(t)
            setDraft(null)
          }
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && open) {
            e.preventDefault()
            e.stopPropagation()
            close()
          } else if (e.key === 'ArrowDown') {
            e.preventDefault()
            if (open) focusWheel(0)
            else show(true)
          }
        }} />
      {open && createPortal(
        sheet ? <div className="ui-select-backdrop" onClick={(e) => e.target === e.currentTarget && close(false)}>{panel}</div> : panel,
        document.body,
      )}
    </span>
  )
}
