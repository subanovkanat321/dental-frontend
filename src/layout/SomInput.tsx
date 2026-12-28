import type { ChangeEvent, InputHTMLAttributes } from 'react'

import { caretAfterDigits } from '../clinic/phone'
import { somNumber } from '../lib/time'

const only = (s: string) => s.replace(/\D/g, '')
const grouped = (digits: string) => digits === '' ? '' : somNumber(Number(digits))

/**
 * Сумма в сомах: пока печатают, разряды делятся сами — «14 000», как и во всех суммах на экране. Наружу (onChange) уходят только
 * цифры: «14000». Каретка стоит по счёту цифр слева от неё, как в телефоне (clinic/PhoneInput): правка в середине не уносит её в
 * конец. Backspace сразу за пробелом стирает цифру перед ним, а не один пробел, который тут же вернулся бы.
 *
 * @param max сколько цифр не больше
 */
export function SomInput({ value, onChange, max = 8, ...rest }: {
  value: string; onChange: (digits: string) => void; max?: number
} & Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type' | 'inputMode' | 'max'>) {
  const shown = grouped(only(value))
  const edit = (e: ChangeEvent<HTMLInputElement>) => {
    const el = e.target
    const raw = el.value
    let digits = only(raw)
    let before = only(raw.slice(0, el.selectionStart ?? raw.length)).length
    if (digits === only(shown) && raw.length < shown.length && before > 0) {
      digits = digits.slice(0, before - 1) + digits.slice(before)
      before--
    }
    const zeros = digits.length - digits.replace(/^0+(?=\d)/, '').length
    digits = digits.slice(zeros).slice(0, max)
    // Текст и каретку ставим сразу: React увидит в поле то же значение и не тронет ни его, ни каретку
    const next = grouped(digits)
    const at = caretAfterDigits(next, before - zeros)
    if (el.value !== next) el.value = next
    if (document.activeElement === el) el.setSelectionRange(at, at)
    onChange(digits)
  }
  return <input {...rest} inputMode="numeric" autoComplete="off" value={shown} onChange={edit} />
}
