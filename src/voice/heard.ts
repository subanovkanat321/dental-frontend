import type { RecognitionResult } from '../lib/speech'
import { stripWakeWord } from './speechText'

/**
 * Что услышано голосом — до отправки помощнику (владелец, 2026-12-25: «распознавание тоже улучши»). Две вещи, которые
 * распознавание браузера само не делает:
 * - **варианты.** Браузер знает несколько вариантов одной фразы, а мы брали только первый. Редкую фамилию он пишет
 *   знакомыми словами, верная стоит вторым-третьим вариантом — их шлём серверу, и он берёт тот, где имена как у пациентов
 *   и врачей клиники (HeardVariants.java);
 * - **оборванная фраза.** Браузер заканчивает слушать на первой же паузе: «запиши Асанова на…» — и человек, подбиравший
 *   слово, получал ответ на полфразы. Фразу, которая явно не окончена, дослушиваем.
 */

/** Сколько вариантов одной фразы просим у браузера и шлём серверу (главный и запасные). */
export const HEARD_VARIANTS = 5

/** Сколько ждём продолжения оборванной фразы: дольше — человек просто замолчал. */
export const CONTINUE_WAIT_MS = 2500

/** Сколько раз подряд дослушиваем одну фразу. */
export const MAX_CONTINUES = 2

// На предлоге фраза не кончается: «запиши на», «выручка за», «перенеси с»
const PREPOSITIONS = new Set(['в', 'во', 'на', 'к', 'ко', 'с', 'со', 'у', 'о', 'об', 'от', 'до', 'для', 'по', 'за', 'из', 'без', 'под', 'над', 'при', 'про',
  'через', 'после', 'перед', 'около', 'между'])
// …и на союзе — если это не вся фраза («Что?» — просьба повторить)
const LINKS = new Set(['и', 'а', 'но', 'или', 'либо', 'что', 'чтобы', 'если', 'когда', 'потому', 'затем'])
// Слова, после которых обязательно идёт «кого» или «что»: сами по себе — только начало фразы. «Запиши» и «записать» сюда не
// входят: ими отвечают «да» на карточку (speechText.ts, YES)
const STARTERS = new Set(['запишите', 'перенеси', 'перенесите', 'перенести', 'напомни', 'напомните', 'найди', 'найдите', 'покажи', 'покажите',
  'открой', 'откройте', 'добавь', 'добавьте', 'создай', 'создайте', 'поставь', 'поставьте', 'назначь', 'назначьте', 'сколько', 'какой', 'какая',
  'какие', 'какое', 'скажи', 'скажите', 'расскажи', 'расскажите'])
// Человек подбирает слово
const FILLER = /^(?:э+|м+|ну|значит)$/
const POLITE = new Set(['пожалуйста'])

/**
 * Фраза оборвана на полуслове — стоит дослушать: кончается предлогом, союзом или «э-э», состоит из одного слова-начала
 * («покажи…») или одного обращения («Альтрон…»). Осторожно: всё, что может быть законченным ответом («да», «нет», «запиши»,
 * «в три»), оконченным и считается — лишняя пауза перед ответом хуже, чем переспросить.
 */
export function unfinished(text: string): boolean {
  const said = text.trim()
  if (!said) return false
  const words = stripWakeWord(said).toLowerCase().replace(/ё/g, 'е').split(/[^\p{L}\p{N}]+/u).filter((w) => w && !POLITE.has(w))
  // Одно обращение — сам вопрос ещё впереди
  if (words.length === 0) return true
  const last = words[words.length - 1]!
  if (PREPOSITIONS.has(last) || FILLER.test(last)) return true
  if (words.length > 1 && LINKS.has(last)) return true
  return words.every((w) => STARTERS.has(w) || FILLER.test(w))
}

// Врач говорит дальше: «пломба плюс…», «ещё…»
const VISIT_LINKS = new Set(['плюс', 'также', 'еще'])
const TOOTH = /^[1-8][1-8]$/
// «36-й», «зуб 36», «36 и 37» — слова вокруг номера, сами по себе ничего не значат
const AROUND_TOOTH = /^(?:зуб\p{L}{0,3}|номер|и|й|я|м|го|ом|ой)$/u

/**
 * То же на приёме (карточка приёма): «36…» — только номер зуба, работа ещё впереди; «анестезия плюс…». Переспрашивать
 * «Что с 36?» посреди фразы врача — перебивать его.
 */
export function unfinishedVisit(text: string): boolean {
  if (unfinished(text)) return true
  const words = stripWakeWord(text.trim()).toLowerCase().replace(/ё/g, 'е').split(/[^\p{L}\p{N}]+/u).filter(Boolean)
  if (words.length === 0) return false
  if (VISIT_LINKS.has(words[words.length - 1]!)) return true
  return words.some((w) => TOOTH.test(w)) && words.every((w) => TOOTH.test(w) || AROUND_TOOTH.test(w))
}

/** Варианты одной части фразы от браузера: без пустых и повторов, главный — первым. */
export function alternatives(result: RecognitionResult): string[] {
  const out: string[] = []
  const seen = new Set<string>()
  const count = Math.min(result.length ?? 1, HEARD_VARIANTS)
  for (let i = 0; i < count; i++) {
    const text = result[i]?.transcript.trim()
    if (!text) continue
    const key = text.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    out.push(text)
  }
  return out
}

/**
 * Запасные варианты целой фразы из вариантов её частей (без главного — он собран из первых вариантов). В каждом запасном
 * меняется одна часть: сначала вторые варианты частей, потом третьи — так в короткий список попадают самые вероятные.
 */
export function phraseVariants(parts: string[][]): string[] {
  const main = parts.map((p) => p[0] ?? '').join(' ').trim()
  const out: string[] = []
  const depth = Math.max(0, ...parts.map((p) => p.length))
  for (let rank = 1; rank < depth && out.length < HEARD_VARIANTS - 1; rank++) {
    for (let i = 0; i < parts.length && out.length < HEARD_VARIANTS - 1; i++) {
      const other = parts[i]?.[rank]
      if (other === undefined) continue
      const phrase = parts.map((p, at) => (at === i ? other : p[0] ?? '')).join(' ').trim()
      if (phrase && phrase !== main && !out.includes(phrase)) out.push(phrase)
    }
  }
  return out
}
