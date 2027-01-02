import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'

import { focusNext } from '../lib/advance'
import { ageYears, yearsText } from '../lib/age'
import { todayIn } from '../lib/time'

import { birthProblem, birthText, fullYear, parseBirth, typeBirth, type BirthProblem } from './birthText'
import { BirthWheels } from './BirthWheels'
import { DateInput } from './DateInput'

type Locale = 'ru' | 'ky'
const TEXT: Record<Locale, Record<BirthProblem, string> & { pattern: string; calendar: string; pick: string; age: (years: number) => string }> = {
  ru: { pattern: 'ДД.ММ.ГГГГ', calendar: 'Выбрать в календаре', pick: 'Выберите дату', age: yearsText,
    none: 'Такой даты нет', future: 'Эта дата ещё не наступила', old: 'Проверьте год',
    unfinished: 'Допишите дату: ДД.ММ.ГГГГ', year: 'Напишите год полностью, четыре цифры' },
  ky: { pattern: 'КК.АА.ЖЖЖЖ', calendar: 'Календардан тандоо', pick: 'Күндү тандаңыз', age: (years) => `${years} жаш`,
    none: 'Мындай дата жок', future: 'Бул күн али келе элек', old: 'Жылды текшериңиз',
    unfinished: 'Датаны толук жазыңыз: КК.АА.ЖЖЖЖ', year: 'Жылды толук жазыңыз, төрт сан' },
}

/** Палец, а не мышь (телефон, планшет): дату не печатают, а выбирают барабанами в листе снизу — как время (layout/TimeInput). */
const isTouch = () => typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches

/** `unfinished` — в поле набрана не вся дата (или такой нет): `target.value` тогда пустой, но сохранять «без даты» нельзя. */
export type BirthChange = { target: { value: string }; unfinished: boolean }

/**
 * Дата рождения. Справа в поле — возраст: по нему сразу заметна ошибка.
 *
 * Компьютер (владелец, 2026-12-28: «ввод даты рождения вручную сделай удобнее»): цифры набирают прямо в поле, точки
 * ставятся сами, серым видно, что осталось. Набрали последнюю цифру — фокус уходит дальше. Календарь (год → месяц →
 * день) — по значку справа. Недописанная дата не даст отправить форму: иначе она молча сохранилась бы пустой. Где формы
 * нет — `unfinished`.
 *
 * Телефон и планшет (владелец, 2027-01-02: «дату можно так сделать?» — снимок с тремя колёсиками): нажали на поле —
 * снизу лист с барабанами «день · месяц · год» (layout/BirthWheels), клавиатура не открывается. «Готово» — дата в поле и
 * фокус дальше, как после набора. `autoFocus` (строка «＋ Дата рождения» в карточке) — лист открыт сразу.
 */
export function BirthInput({ value, onChange, label, locale = 'ru', min = '1900-01-01', max = todayIn(), autoFocus = false, onDone }: {
  /** 'ГГГГ-ММ-ДД' или '' */
  value: string
  onChange: (e: BirthChange) => void
  /** Подпись поля для чтения с экрана — та же, что в `<label>` вокруг */
  label: string
  locale?: Locale
  min?: string
  max?: string
  autoFocus?: boolean
  /** Дата набрана целиком. Без него — следующее поле формы с data-advance, а в остальных закрывается клавиатура */
  onDone?: () => void
}) {
  const t = TEXT[locale]
  const id = useId()
  const input = useRef<HTMLInputElement>(null)
  const touch = isTouch()
  const [wheels, setWheels] = useState(() => autoFocus && isTouch())
  const [text, setText] = useState(() => birthText(value))
  /** Что знает форма: пришло другое (календарь, сервер, форму очистили) — показываем его */
  const [sent, setSent] = useState({ value, unfinished: false })
  /** Ушли с поля — недописанное уже ошибка */
  const [left, setLeft] = useState(false)
  if (value !== sent.value) {
    setSent({ value, unfinished: false })
    setText(birthText(value))
    setLeft(false)
  }
  const wrong = birthProblem(text, min, max, true)
  const problem = birthProblem(text, min, max, left)
  const age = value ? ageYears(value) : null

  // После того как React показал новый текст: курсор — на место, дата готова — дальше
  const after = useRef<{ caret: number | null; done: boolean }>({ caret: null, done: false })
  useLayoutEffect(() => {
    const { caret, done } = after.current
    after.current = { caret: null, done: false }
    if (caret != null) input.current?.setSelectionRange(caret, caret)
    if (!done) return
    if (onDone) onDone()
    else focusNext(input.current)
  })
  const stop = wrong ? t[wrong] : ''
  useEffect(() => input.current?.setCustomValidity(stop), [stop])

  const put = (next: string) => {
    setText(next)
    const unfinished = birthProblem(next, min, max, true) != null
    const date = unfinished ? '' : parseBirth(next) ?? ''
    if (date !== sent.value || unfinished !== sent.unfinished) {
      setSent({ value: date, unfinished })
      onChange({ target: { value: date }, unfinished })
    }
    return date
  }
  /** Больше не печатают: год из двух цифр — полностью, дата — в обычном виде. */
  const finish = () => {
    setLeft(true)
    const full = fullYear(text, max)
    const iso = parseBirth(full)
    const next = iso ? birthText(iso) : full
    if (next !== text) put(next)
    return birthProblem(next, min, max, true) == null
  }

  /**
   * Барабаны: выбрали дату ('' — очистили) — она в форме, лист закрыт. Фокус дальше — как после набора цифрами, и тоже
   * после того, как React покажет новое: кнопка «Сохранить» в карточке до этого выключена, фокус на неё не встал бы.
   */
  const picked = (date: string) => {
    setWheels(false)
    if (date !== value) onChange({ target: { value: date }, unfinished: false })
    after.current = { caret: null, done: date !== '' }
  }

  return (
    <>
      {/* Палец: нажатие в любом месте поля (и на подпись вокруг — она <label>) открывает барабаны */}
      <div className={['phone birth-input', problem ? 'is-wrong' : '', touch ? 'is-pick' : ''].filter(Boolean).join(' ')} onClick={touch ? () => setWheels(true) : undefined}>
        <input ref={input} inputMode="numeric" autoComplete="off" enterKeyHint="done" autoFocus={autoFocus && !touch} aria-label={label}
          placeholder={touch ? t.pick : t.pattern} readOnly={touch} aria-haspopup={touch ? 'dialog' : undefined} aria-expanded={touch ? wheels : undefined}
          aria-invalid={problem ? true : undefined} aria-describedby={problem ? `${id}-wrong` : age != null ? `${id}-age` : undefined} value={text}
          onChange={(e) => {
            const el = e.target
            const atEnd = (el.selectionStart ?? el.value.length) >= el.value.length
            const next = typeBirth(el.value, text, el.selectionStart ?? el.value.length)
            const date = put(next.text)
            setLeft(false)
            after.current = { caret: next.caret, done: atEnd && !!date && date !== value }
          }}
          onBlur={finish}
          onKeyDown={(e) => {
            // Планшет с клавиатурой: «вниз» или пробел открывают барабаны — как «вниз» у поля времени
            if (touch && (e.key === 'ArrowDown' || e.key === ' ')) {
              e.preventDefault()
              setWheels(true)
              return
            }
            // «Готово» с ошибкой — остаёмся в поле: форма не отправится и фокус не уйдёт
            if (e.key !== 'Enter' || finish()) return
            e.preventDefault()
            e.stopPropagation()
          }} />
        {text !== '' && text.length < t.pattern.length && (
          <span className="birth-rest" aria-hidden="true"><i>{text}</i>{t.pattern.slice(text.length)}</span>
        )}
        {age != null && <span id={`${id}-age`} className="birth-age">{t.age(age)}</span>}
        {touch ? (
          <span className="date-input icon-only" aria-hidden="true">
            <svg className="date-ico" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6"><rect x="3" y="4.5" width="14" height="12.5" rx="2" /><path d="M3 8.5h14M7 2.5v4M13 2.5v4" /></svg>
          </span>
        ) : (
          <DateInput birth iconOnly locale={locale} aria-label={t.calendar} min={min} max={max} value={value}
            onChange={(e) => onChange({ target: { value: e.target.value }, unfinished: false })} />
        )}
      </div>
      {problem && <p id={`${id}-wrong`} className="error" role="alert">{t[problem]}</p>}
      {wheels && <BirthWheels label={label} locale={locale} ageText={t.age} min={min} max={max} value={value} onPick={picked} onClose={() => setWheels(false)} />}
    </>
  )
}
