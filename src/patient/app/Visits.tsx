import { useState } from 'react'

import { EmptyState } from '../../layout/EmptyState'
import { LineIcon } from '../../layout/LineIcon'
import { Loading } from '../../layout/Loading'
import { dateOf } from '../../lib/time'
import { FindMyVisits } from '../care/FindMyVisits'
import { usePapers, useSmile } from './data'
import { errorText, type Ctx } from './model'
import { callName } from './names'
import { PastCard } from './PastCard'
import { belongsTo, pastOf, peopleOf, soonOf } from './people'
import { SoonCard } from './SoonCard'
import { ClinicRequestCards } from './ClinicRequests'
import { TimeRequestCard } from './TimeRequests'
import { PaPage, PaPeople, PaSwitch } from './ui'

/** Сколько прошедших приёмов сразу; остальные — «Показать ещё»: у каждого рисунки зубов, и за годы их десятки. */
const PAGE = 12

/**
 * «Приёмы»: предстоящие и история — раздельно, во всех клиниках сразу; чьи — свои, ребёнка или все вместе. Приём другой клиники
 * открывается так же: она выбирается сама.
 */
export function Visits({ ctx, past = false, who = 'all' }: { ctx: Ctx; past?: boolean; who?: string }) {
  const { me, t } = ctx
  const smile = useSmile()
  const papers = usePapers().data
  const [shown, setShown] = useState(PAGE)
  const people = peopleOf(me, smile.data)
  const person = people.find((p) => p.key === who)
  const soon = soonOf(me, smile.data).filter((s) => !person || belongsTo(person, s))
  const history = pastOf(smile.data).filter((v) => !person || belongsTo(person, v))
  const mixed = people.length > 1 && !person
  // Тот же экран, другой список: «Назад» не должен перебирать переключения
  const pick = (next: { past?: boolean; who?: string }) => { setShown(PAGE); ctx.instead({ name: 'visits', past, who, ...next }) }
  const book = () => ctx.go({ name: 'book', forName: person && person.kind !== 'self' ? person.name : undefined })
  const canBook = person?.kind !== 'ward' && person?.kind !== 'other'
  // Клиника ещё не выбрана — сначала найти её
  const find = Boolean(me.clinicChoices?.length)
  const years = [...new Set(history.slice(0, shown).map((v) => dateOf(v.startAt!).slice(0, 4)))]
  return (
    <PaPage title={t('paVisits')} className="pa-visits-page">
      <div className="pa-toolbar">
        <PaSwitch label={t('paVisits')} value={past ? 'past' : 'soon'} onChange={(v) => pick({ past: v === 'past' })}
          options={[{ value: 'soon', label: t('paSoon'), count: soon.length }, { value: 'past', label: t('paPast') }]} />
        <PaPeople people={people} value={person?.key ?? 'all'} onChange={(key) => pick({ who: key })} t={t} />
      </div>
      {!past && (
        <>
          <TimeRequestCard ctx={ctx} />
          <ClinicRequestCards ctx={ctx} />
          {soon.length > 0 ? (
            <ul className="pa-visits pa-list">{soon.map((s) => <SoonCard key={`${s.clinicId ?? 0}-${s.id}`} ctx={ctx} s={s} who={mixed} />)}</ul>
          ) : (
            <EmptyState title={person && person.kind !== 'self' ? t('paNoSoonOf', { name: callName(person.name) }) : t('paNoSoon')}
              action={canBook && me.bookingEnabled && <button type="button" className="btn primary" onClick={book}>{find ? t('findTitle') : t('paBook')}</button>}>{find ? t('noBookingsHint') : t('homeNoneHint')}</EmptyState>
          )}
          {soon.length > 0 && me.bookingEnabled && canBook && (
            <button type="button" className="pa-add" onClick={book}><LineIcon name="plus" size={20} />{t('bookAnother')}</button>
          )}
        </>
      )}
      {past && (
        <>
          {smile.isPending && <Loading text={t('loading')} offlineText={t('offlineWait')} />}
          {smile.error && <p className="error" role="alert">{errorText(t, smile.error, me.clinicContact)}</p>}
          {smile.isSuccess && history.length === 0 && <EmptyState title={t('paNoPast')} action={!person && <FindMyVisits t={t} />}>{t('paNoPastHint')}</EmptyState>}
          {years.map((year) => (
            <section key={year} className="pa-year" aria-label={year}>
              <h2>{year}</h2>
              <ul className="pa-list">
                {history.slice(0, shown).filter((v) => dateOf(v.startAt!).startsWith(year)).map((v) => (
                  <PastCard key={v.id} ctx={ctx} v={v} who={mixed} payment={papers?.payments?.find((p) => p.appointmentId === v.id)} />
                ))}
              </ul>
            </section>
          ))}
          {history.length > shown && <button type="button" className="btn pa-more-btn" onClick={() => setShown((n) => n + PAGE)}>{t('paShowMore', { n: history.length - shown })}</button>}
        </>
      )}
    </PaPage>
  )
}
