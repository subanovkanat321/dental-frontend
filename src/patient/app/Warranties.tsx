import { useQuery } from '@tanstack/react-query'

import { api, unwrap, type Schemas } from '../../api/client'
import type { CT } from '../cabinet/texts'
import { dateYear, type Lang } from '../i18n'
import { callName } from './names'
import { PaCard, PaIcon } from './ui'

type Item = Schemas['MyWarrantiesItem']

/**
 * «Мои гарантии»: на какие работы клиника дала гарантию и до какого числа — свои и ребёнка без своего Telegram, во всех клиниках
 * (отбирает сервер). Только чтение: без врача, причин и обращений; аннулированные сервер не отдаёт. Гарантий нет — карточки нет.
 */
export function Warranties({ t, lang }: { t: CT; lang: Lang }) {
  const mine = useQuery({ queryKey: ['patient-warranties'], queryFn: () => unwrap(api.GET('/api/patient/warranties')) })
  const cards = (mine.data?.cards ?? []).filter((c) => c.items.length > 0)
  if (!cards.length) return null
  return (
    <PaCard title={t('warrantyTitle')} icon="shield" tone="family" hint={t('warrantyHint')}>
      <ul className="pa-strip">
        {cards.flatMap((c) => c.items.map((w, i) => <Warranty key={`${c.patientId}-${i}`} w={w} clinic={c.clinicName} who={c.patientName} t={t} lang={lang} />))}
      </ul>
    </PaCard>
  )
}

/** Одна работа: «Пломба · зуб 36», клиника и день работы, до какого числа гарантия (последние два месяца — и сколько осталось). */
function Warranty({ w, clinic, who, t, lang }: { w: Item; clinic: string; who?: string; t: CT; lang: Lang }) {
  const left = w.active && w.daysLeft != null && w.daysLeft < 60 ? (w.daysLeft === 0 ? t('warrantyLastDay') : t('warrantyLeft', { n: w.daysLeft })) : ''
  return (
    <li>
      <PaIcon icon={w.active ? 'shield' : 'clock'} tone={w.active ? 'papers' : 'muted'} />
      <span className="pa-row-text">
        <strong>{w.serviceName}{w.tooth != null ? ` · ${t('warrantyTooth', { tooth: w.tooth })}` : ''}</strong>
        <span className="pa-hint">{[who && callName(who), clinic, t('warrantyDone', { date: dateYear(lang, w.startsOn) })].filter(Boolean).join(' · ')}</span>
        <span className="pa-visit-tags">
          <span className={w.active ? 'pa-tag is-ok' : 'pa-tag'}>{t(w.active ? 'warrantyUntil' : 'warrantyExpired', { date: dateYear(lang, w.endsOn) })}</span>
          {left && <span className="pa-tag is-wait">{left}</span>}
        </span>
      </span>
    </li>
  )
}
