/** Буквы, которые на модели не спутать с цифрой; «П» не берём: «П-0012» — код пациента у клиник Tish. */
const LETTERS = 'АБВГДЕКМНРСТ'

/**
 * Метка пациента, пока клиника не назвала своей: буква и три цифры — «К-482» (владелец, 31.12.2026: «как техникам такое
 * придумывать»). Короткая — чтобы написать на модели, и не занятая другим заказом: по ней работу находят на полке.
 */
export function newMark(taken: readonly (string | undefined)[], random: () => number = Math.random): string {
  const busy = new Set(taken.map((m) => m?.trim().toUpperCase()))
  const from = Math.floor(random() * LETTERS.length * 900)
  // Начинаем со случайного места и идём подряд: свободная метка найдётся всегда, пока их меньше десяти тысяч
  for (let i = 0; i < LETTERS.length * 900; i++) {
    const n = (from + i) % (LETTERS.length * 900)
    const mark = `${LETTERS[Math.floor(n / 900)]}-${100 + (n % 900)}`
    if (!busy.has(mark)) return mark
  }
  return ''
}
