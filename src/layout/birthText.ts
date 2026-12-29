/**
 * Дата рождения руками (layout/BirthInput.tsx) — разбор набранного, без React: что показать после нажатия, какая это дата
 * и что в ней не так. На iPhone цифровая клавиатура без точки, поэтому точки встают сами, а «5» в начале дня — это «05».
 */

/** Что не так: нет такого дня, ещё не наступил, слишком давно, недописали, год двумя цифрами, по которым век не понять. */
export type BirthProblem = 'none' | 'future' | 'old' | 'unfinished' | 'year'

const DAYS = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
const digits = (s: string) => s.replace(/\D/g, '')

/** '1990-03-15' → «15.03.1990»; пусто — ''. */
export const birthText = (iso: string) => iso.split('-').reverse().join('.')

/** Цифры по порядку — в день, месяц и год: «15031990», «5.3.1990» и «5/3/1990» → «05.03.1990». */
function spread(raw: string): string {
  const parts = ['', '', '']
  let i = 0
  for (const c of raw) {
    if (/\d/.test(c)) {
      if (i < 2 && parts[i]!.length === 2) i++
      if (parts[i]!.length === (i < 2 ? 2 : 4)) break
      // День не начинается с 4–9, а месяц с 2–9: впереди не хватает нуля
      parts[i] += i < 2 && !parts[i] && Number(c) > (i ? 1 : 3) ? `0${c}` : c
    } else if (i < 2 && Number(parts[i]) > 0) {
      parts[i] = parts[i]!.padStart(2, '0')
      i++
    }
  }
  return parts.filter(Boolean).join('.')
}

/**
 * Поле после нажатия. `raw` — что в поле сейчас, `prev` — что было, `caret` — где курсор.
 * Курсор вернётся числом, только если его надо поставить самим: null — браузер поставил верно.
 */
export function typeBirth(raw: string, prev: string, caret: number): { text: string; caret: number | null } {
  // Вставили «1990-03-15» (так дату пишут программы)
  const iso = /^\D*(\d{4})\D(\d{1,2})\D(\d{1,2})(?!\d)/.exec(raw)
  if (iso) return { text: spread(`${iso[3]}.${iso[2]}.${iso[1]}`), caret: null }
  // Дописывают в конец или стирают с конца
  if (caret >= raw.length) return { text: spread(raw), caret: null }
  const all = digits(raw)
  if (all.length > 8) {
    // Дата полная, цифру набрали в середине — она заменяет следующую: так исправляют одну ошибку
    const at = Math.min(digits(raw.slice(0, caret)).length, 8)
    const d = (all.slice(0, at) + all.slice(at + all.length - digits(prev).length)).slice(0, 8)
    return { text: `${d.slice(0, 2)}.${d.slice(2, 4)}.${d.slice(4)}`, caret: at + (at > 2 ? 1 : 0) + (at > 4 ? 1 : 0) }
  }
  // Стирают в середине: ничего не двигаем, иначе цифры года съедут в месяц, а курсор прыгнет
  return { text: raw.replace(/[^\d.]/g, ''), caret: null }
}

/** «15.03.1990» → '1990-03-15'; недописанная или несуществующая (31.02) — null. */
export function parseBirth(text: string): string | null {
  const m = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(text) ?? /^(\d{2})\.?(\d{2})\.?(\d{4})$/.exec(text)
  if (!m) return null
  const [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])]
  const date = new Date(Date.UTC(y, mo - 1, d))
  return date.getUTCFullYear() === y && date.getUTCMonth() === mo - 1 && date.getUTCDate() === d ? date.toISOString().slice(0, 10) : null
}

/** «15.03.90» → «15.03.1990», «15.03.15» → «15.03.2015». «19» и «20» не трогаем: это может быть начало года. */
export function fullYear(text: string, max: string): string {
  const m = /^(\d{1,2}\.\d{1,2}\.)(\d{2})$/.exec(text)
  if (!m || m[2] === '19' || m[2] === '20') return text
  return `${m[1]}${Number(m[2]) > Number(max.slice(2, 4)) ? '19' : '20'}${m[2]}`
}

/** Ошибка в набранном; `done` — уже не печатают: недописанное тоже ошибка. Нет дня «32» — говорим сразу, не ждём года. */
export function birthProblem(text: string, min: string, max: string, done: boolean): BirthProblem | null {
  if (!text) return null
  const iso = parseBirth(text)
  if (iso) return iso > max ? 'future' : iso < min ? 'old' : null
  const [d = '', m = '', y = ''] = text.split('.')
  if (d.length === 2 && (Number(d) < 1 || Number(d) > 31)) return 'none'
  if (m.length === 2 && (Number(m) < 1 || Number(m) > 12 || Number(d) > DAYS[Number(m) - 1]!)) return 'none'
  if (y.length === 4) return 'none'
  return !done ? null : y === '19' || y === '20' ? 'year' : 'unfinished'
}
