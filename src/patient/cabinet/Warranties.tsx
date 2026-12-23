import { useQuery } from '@tanstack/react-query'

import { api, unwrap, type Schemas } from '../../api/client'
import { dateYear, type Lang } from '../i18n'
import type { CT } from './texts'

type Item = Schemas['MyWarrantiesItem']

/**
 * «Мои гарантии» в кабинете: на какие работы клиника дала гарантию и до какого числа — по своим карточкам пациента во
 * всех клиниках (сервер сам отбирает их по Telegram или пациентской сессии). Только чтение: без врача, причин и обращений;
 * аннулированные гарантии сервер пациенту не отдаёт. Гарантий нет — раздела нет.
 */
export function Warranties({ t, lang }: { t: CT; lang: Lang }) {
  const mine = useQuery({ queryKey: ['patient-warranties'], queryFn: () => unwrap(api.GET('/api/patient/warranties')) })
  const cards = (mine.data?.cards ?? []).filter((c) => c.items.length > 0)
  if (!cards.length) return null
  return (
    <section className="cab-band" id="warranties" aria-labelledby="cab-warranties">
      <p className="cab-eyebrow">{t('warrantyEyebrow')}</p>
      <h2 id="cab-warranties">{t('warrantyTitle')}</h2>
      <p className="cab-small">{t('warrantyHint')}</p>
      <div className="cab-docs">
        {cards.flatMap((c) => c.items.map((w, i) => <WarrantyItem key={`${c.patientId}-${i}`} w={w} clinic={c.clinicName} t={t} lang={lang} />))}
      </div>
    </section>
  )
}

/** Одна работа: «Пломба · зуб 36», клиника и день работы, ниже — до какого числа гарантия (последние два месяца — и сколько осталось). */
function WarrantyItem({ w, clinic, t, lang }: { w: Item; clinic: string; t: CT; lang: Lang }) {
  return (
    <article className="cab-glass cab-doc">
      <span className="cab-card-icon" aria-hidden="true">🛡</span>
      <div className="cab-doc-body">
        <h3>{w.serviceName}{w.tooth != null ? ` · ${t('warrantyTooth', { tooth: w.tooth })}` : ''}</h3>
        <p className="cab-muted">{[clinic, t('warrantyDone', { date: dateYear(lang, w.startsOn) })].filter(Boolean).join(' · ')}</p>
        <p className="cab-doc-sum">
          {w.active
            ? <b>{t('warrantyUntil', { date: dateYear(lang, w.endsOn) })}</b>
            : <span className="cab-small">{t('warrantyExpired', { date: dateYear(lang, w.endsOn) })}</span>}
          {w.active && w.daysLeft != null && w.daysLeft < 60 && (
            <span className="cab-small">{w.daysLeft === 0 ? t('warrantyLastDay') : t('warrantyLeft', { n: w.daysLeft })}</span>
          )}
        </p>
      </div>
    </article>
  )
}
