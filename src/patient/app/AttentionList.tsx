import { useState, type ReactNode } from 'react'

import type { LineIconName } from '../../layout/LineIcon'
import { dateOf, somText } from '../../lib/time'
import { dateYear, whenAt } from '../i18n'
import type { Attention } from './attention'
import { useInClinic } from './data'
import { errorText, type Ctx, type Screen } from './model'
import { PaCard, PaIcon } from './ui'

/** Сколько строк сразу: больше — под «Ещё», чтобы главная не превратилась в список дел. */
const FIRST = 3

type Line = { key: string; icon: LineIconName; tone: string; title: string; hint?: string; go: string; to: Screen; clinicId?: number; here?: boolean; book?: boolean }

/** «Важно» на главной: что ждёт пациента — строкой с одной кнопкой. Нечего показать — карточки нет. */
export function AttentionList({ ctx, items }: { ctx: Ctx; items: Attention[] }) {
  const { t, lang, me } = ctx
  const [all, setAll] = useState(false)
  const open = useInClinic(ctx)
  if (!items.length) return null
  const line = (a: Attention, i: number): Line => {
    const key = `${a.kind}-${i}`
    switch (a.kind) {
      case 'deposit': return { key, icon: 'card', tone: 'wait', title: t('paDeposit', { sum: somText(a.booking.depositSom ?? 0) }), hint: t('paDepositHint', { when: whenAt(lang, a.booking.startAt!).toLowerCase() }),
        go: t('paDepositGo'), to: { name: 'booking', id: a.booking.id } }
      case 'plan': return { key, icon: 'signDoc', tone: 'treatment', title: a.plan.forName ? t('paPlanWaitsOf', { name: a.plan.forName }) : t('paPlanWaits'),
        hint: t('paPlanWaitsHint', { clinic: a.plan.clinicName ?? '', sum: somText(a.plan.totalSom) }), go: t('paPlanGo'), to: { name: 'plan', id: a.plan.id } }
      case 'debt': return { key, icon: 'wallet', tone: 'wait', title: t('paDebt', { sum: somText(a.som) }), hint: a.count === 1 ? t('paDebtHint1') : t('paDebtHint', { n: a.count }), go: t('paDebtGo'), to: { name: 'papers' } }
      case 'braces': return { key, icon: 'repeat', tone: 'visits', title: t('bracesNext'),
        hint: `${a.next.forName ? `${a.next.forName} · ` : ''}${t('paBracesHint', { when: whenAt(lang, `${a.next.preset.date}T${a.next.preset.time}:00+06:00`) })}`,
        go: t('bracesBook'), to: { name: 'book', preset: a.next.preset, forName: a.next.forName }, book: true }
      case 'checkup': return { key, icon: 'bell', tone: 'care', title: a.checkup.self ? t('paDue') : t('paDueOf', { name: a.checkup.name ?? '' }),
        hint: a.checkup.lastVisit ? t('paDueHint', { date: dateYear(lang, dateOf(a.checkup.lastVisit)) }) : a.checkup.clinicName, go: a.checkup.self ? t('paBook') : t('paDueGo'),
        to: { name: 'book', forName: a.checkup.self ? undefined : a.checkup.name }, clinicId: a.checkup.clinicId, here: a.checkup.current }
      case 'rate': return { key, icon: 'star', tone: 'bonuses', title: t('paRate'), hint: t('paRateHint', { doctor: a.visit.doctorName ?? a.visit.clinic.name ?? '', date: dateYear(lang, dateOf(a.visit.startAt!)) }),
        go: t('paRateGo'), to: { name: 'visits', past: true } }
    }
  }
  const lines = items.map(line)
  const shown = all ? lines : lines.slice(0, FIRST)
  const rest = lines.length - FIRST
  const row = (l: Line): ReactNode => (
    <li key={l.key} className="pa-alert">
      <PaIcon icon={l.icon} tone={l.tone} />
      <span className="pa-row-text"><strong>{l.title}</strong>{l.hint && <span className="pa-hint">{l.hint}</span>}</span>
      <button type="button" className="btn small" aria-label={`${l.go}: ${l.title}`} disabled={open.isPending} onClick={() => open.mutate({ clinicId: l.clinicId, here: l.here ?? true, to: l.to })}>{l.go}</button>
    </li>
  )
  return (
    <PaCard title={t('paWarn')} icon="bell" tone="wait" className="pa-warn"
      more={rest > 0 && <button type="button" className="link" aria-expanded={all} onClick={() => setAll((x) => !x)}>{all ? t('paWarnLess') : t('paWarnMore', { n: rest })}</button>}>
      <ul className="pa-alerts">{shown.map(row)}</ul>
      {open.error && <p className="error" role="alert">{errorText(t, open.error, me.clinicContact)}</p>}
    </PaCard>
  )
}
