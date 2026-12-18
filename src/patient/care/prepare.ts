/** Вид приёма по названию услуги — для памятки «Как подготовиться» (общие советы, не медицинские назначения). */
export type PrepKind = 'surgery' | 'ortho' | 'clean' | 'exam' | 'general'

export function prepKind(service: string | null | undefined): PrepKind {
  const s = (service ?? '').toLowerCase()
  if (/имплант|удален|удалён|хирург|синус|резекц|тиш алуу|операци/.test(s)) return 'surgery'
  if (/брекет|ортодонт|элайнер|каппа|капа|ретейнер|прикус/.test(s)) return 'ortho'
  if (/чистк|гигиен|отбел|налёт|налет|тазалоо|агартуу/.test(s)) return 'clean'
  if (/осмотр|консульт|диагност|кароо|кеңеш/.test(s)) return 'exam'
  return 'general'
}

/** Ключи текстов: сначала по виду приёма, потом общие. */
export function prepKeys(kind: PrepKind): string[] {
  const specific = kind === 'general' ? [] : { surgery: 4, ortho: 3, clean: 3, exam: 3 }[kind]
  const own = Array.from({ length: specific as number }, (_, i) => `prep${kind[0]!.toUpperCase()}${kind.slice(1)}${i + 1}`)
  return [...own, 'prepGeneral1', 'prepGeneral2', 'prepGeneral4']
}
