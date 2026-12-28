/**
 * Имя для обращения. В карточке пациента клиника пишет «Фамилия Имя Отчество», а Telegram отдаёт «Имя Фамилия» — порядок
 * неизвестен. Раньше брали первое слово, и половину людей приложение звало по фамилии («Здравствуйте, Асанова!»). Теперь
 * смотрим на окончания: слово, похожее на фамилию, проигрывает; отчество не берём; непонятно — первое слово, как было.
 */

/** Окончания, по которым фамилия видна сразу. */
const SURNAME = /(ов|ова|ев|ева|ёв|ёва|ский|ская|цкий|цкая|енко|чук|дзе|швили|ov|ova|ev|eva|sky|skaya|enko)$/i
/** Бывают и у фамилий, и у имён: «Ильин» и «Мартин», «Толстая» и «Аглая». */
const MAYBE = /(ин|ина|ын|ына|ий|ый|ая|ян|ко|in|ina|yan)$/i
const PATRONYMIC = /(ович|евич|ьич|овна|евна|ична|ovich|evich|ovna|evna)$/i
/** «Асан уулу Бакыт», «Бакыт Асан кызы»: слово перед уулу/кызы — имя отца. */
const SON_OF = /^(уулу|кызы|тегин|uulu|kyzy)$/i

/** Имена, которые по окончанию похожи на фамилию. */
const NAMES = new Set(`ева лев яков алина ирина марина карина полина кристина арина сабина медина амина зарина мадина галина регина нина дина ангелина
  эвелина екатерина антонина валентина эльвина эльмина самина камина ясмина альбина эмина айдина жамина тахмина акмарал сурайна юлина лина мина рина
  константин мартин валентин амин эмин ясин ислам дин нуридин дмитрий юрий анатолий василий виталий евгений аркадий григорий геннадий георгий
  валерий арсений алтын ян аглая ая майя`.split(/\s+/))

function surnameScore(word: string): number {
  const w = word.toLowerCase()
  if (NAMES.has(w) || /дин$/.test(w)) return 0
  return SURNAME.test(w) ? 2 : MAYBE.test(w) ? 1 : 0
}

/** «Асанова Айгуль Бакытовна» → «Айгуль»; пусто — ''. */
export function callName(fullName?: string | null): string {
  let words = (fullName ?? '').replace(/[«»"“”]/g, ' ').trim().split(/\s+/).filter(Boolean)
  if (!words.length) return ''
  const son = words.findIndex((w) => SON_OF.test(w))
  if (son > 0 && words.length > 2) words = words.filter((_, i) => i !== son && i !== son - 1)
  const known = words.filter((w) => !PATRONYMIC.test(w))
  if (known.length) words = known
  let best = words[0]!
  for (const w of words) if (surnameScore(w) < surnameScore(best)) best = w
  return best.charAt(0).toUpperCase() + best.slice(1)
}

/** Буквы на кружке человека: первая буква имени и фамилии; служебные кавычки и цифры не берём. */
export function monogram(fullName?: string | null): string {
  const letters = (fullName ?? '').split(/\s+/).map((w) => w.replace(/[^\p{L}]/gu, '')).filter(Boolean)
  return letters.slice(0, 2).map((w) => w.charAt(0).toUpperCase()).join('')
}
