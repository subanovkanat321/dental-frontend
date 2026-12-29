import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'

import { focusNext } from '../lib/advance'
import { ageYears, yearsText } from '../lib/age'
import { todayIn } from '../lib/time'

import { birthProblem, birthText, fullYear, parseBirth, typeBirth, type BirthProblem } from './birthText'
import { DateInput } from './DateInput'

type Locale = 'ru' | 'ky'
const TEXT: Record<Locale, Record<BirthProblem, string> & { pattern: string; calendar: string; age: (years: number) => string }> = {
  ru: { pattern: 'ДД.ММ.ГГГГ', calendar: 'Выбрать в календаре', age: yearsText,
    none: 'Такой даты нет', future: 'Эта дата ещё не наступила', old: 'Проверьте год',
    unfinished: 'Допишите дату: ДД.ММ.ГГГГ', year: 'Напишите год полностью, четыре цифры' },
  ky: { pattern: 'КК.АА.ЖЖЖЖ', calendar: 'Календардан тандоо', age: (years) => `${years} жаш`,
    none: 'Мындай дата жок', future: 'Бул күн али келе элек', old: 'Жылды текшериңиз',
    unfinished: 'Датаны толук жазыңыз: КК.АА.ЖЖЖЖ', year: 'Жылды толук жазыңыз, төрт сан' },
}

const touch = () => typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches

/** `unfinished` — в поле набрана не вся дата (или такой нет): `target.value` тогда пустой, но сохранять «без даты» нельзя. */
export type BirthChange = { target: { value: string }; unfinished: boolean }

/**
 * Дата рождения (владелец, 2026-12-28: «ввод даты рождения вручную сделай удобнее»): цифры набирают прямо в поле, точки
 * ставятся сами, серым видно, что осталось, справа — возраст: по нему сразу заметна ошибка. Набрали последнюю цифру —
 * фокус уходит дальше, клавиатура телефона закрывается. Календарь (год → месяц → день) — по значку справа.
 *
 * Недописанная дата не даст отправить форму: иначе она молча сохранилась бы пустой. Где формы нет — `unfinished`.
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
    else if (!focusNext(input.current) && touch()) input.current?.blur()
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

  return (
    <>
      <div className={problem ? 'phone birth-input is-wrong' : 'phone birth-input'}>
        <input ref={input} inputMode="numeric" autoComplete="off" enterKeyHint="done" autoFocus={autoFocus} aria-label={label} placeholder={t.pattern}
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
            // «Готово» с ошибкой — остаёмся в поле: форма не отправится и фокус не уйдёт
            if (e.key !== 'Enter' || finish()) return
            e.preventDefault()
            e.stopPropagation()
          }} />
        {text !== '' && text.length < t.pattern.length && (
          <span className="birth-rest" aria-hidden="true"><i>{text}</i>{t.pattern.slice(text.length)}</span>
        )}
        {age != null && <span id={`${id}-age`} className="birth-age">{t.age(age)}</span>}
        <DateInput birth iconOnly locale={locale} aria-label={t.calendar} min={min} max={max} value={value}
          onChange={(e) => onChange({ target: { value: e.target.value }, unfinished: false })} />
      </div>
      {problem && <p id={`${id}-wrong`} className="error" role="alert">{t[problem]}</p>}
    </>
  )
}
