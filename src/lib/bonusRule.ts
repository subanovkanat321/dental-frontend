import type { Schemas } from '../api/client'
import { groupLabel } from '../clinic/services'

type Rule = Schemas['CashbackGroupRule']

/** Правила разделов, что действуют: процент меньше общего (так же отбирает сервер, V334 бэкенда). */
export function rulesInForce(earnPercent: number, rules: readonly Rule[] | null | undefined): Rule[] {
  return (rules ?? []).filter((r) => r.group != null && r.earnPercent < earnPercent)
}

const WORDS = {
  ru: { base: (p: number) => `${p}\u00a0% от оплаты`, except: ', кроме: ' },
  ky: { base: (p: number) => `төлөмдүн ${p}\u00a0%ы`, except: ', бонус берилбейт: ' },
} as const

/**
 * Правило бонусов словами для пациента — как в сообщениях бота: «5 % от оплаты, кроме: Ортопедия, Имплантация;
 * Ортодонтия — 2 %». Разделов нет — «5 % от оплаты».
 */
export function bonusRuleText(earnPercent: number, rules: readonly Rule[] | null | undefined, lang: 'ru' | 'ky' = 'ru'): string {
  const w = WORDS[lang]
  const active = rulesInForce(earnPercent, rules)
  const none = active.filter((r) => r.earnPercent === 0).map((r) => groupLabel(r.group, lang))
  const own = active.filter((r) => r.earnPercent > 0).map((r) => `${groupLabel(r.group, lang)} — ${r.earnPercent}\u00a0%`)
  return w.base(earnPercent) + (none.length > 0 ? w.except + none.join(', ') : '') + own.map((s) => `; ${s}`).join('')
}
