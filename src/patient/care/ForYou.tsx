import { useQuery } from '@tanstack/react-query'

import { api, unwrap, type Schemas } from '../../api/client'
import { addDays, dateOf, todayIn } from '../../lib/time'
import { topicForService, topicInfo } from '../../learn/catalog'
import { dateYear, type Lang, type T } from '../i18n'
import { BrushEntry } from './BrushEntry'
import { CareEntry } from './CareEntry'
import { hasTeeth, mouthsOf } from './mouths'
import { PlanProgress } from './PlanProgress'
import { showsProgress } from './progress'
import './care.css'

type Plan = Schemas['PlanOffersPatientPlan']
type Checkup = Schemas['MySmileCheckup']
type Smile = Schemas['MySmileView']

export type ForYouActions = {
  teeth: () => void
  brush: () => void
  openPlan: (id: number) => void
  bookNext: (plan: Plan) => void
  /** Записаться на профосмотр — в клинику осмотра (другую сначала выбираем) */
  bookCheckup: (c: Checkup) => void
  /** Тема «Для пациента» после лечения: /learn/<тема> */
  learn: (slug: string) => void
}

/** Сколько дней после визита предлагаем почитать о нём: потом совет уже не к месту. */
const LEARN_DAYS = 30

/** Последний свой визит за {@link LEARN_DAYS} дней, к услуге которого есть тема «Для пациента». */
function recentTopic(smile: Smile | undefined, today = todayIn()) {
  const from = addDays(today, -LEARN_DAYS)
  const visits = (smile?.clinics ?? []).flatMap((c) => c.visits ?? []).filter((v) => v.self && v.startAt && dateOf(v.startAt) >= from)
    .sort((a, b) => b.startAt!.localeCompare(a.startAt!))
  for (const v of visits) {
    const slug = topicForService(v.serviceName)
    // Осмотр и чистка — тоже темы, но «после лечения» о них не нужно
    if (slug && slug !== 'hygiene') return slug
  }
  return null
}

/**
 * «Для вас» на главной (2026-12-02, «чтобы пациенты остались»): одно место, где видно, что делать дальше, — прогресс
 * плана с записью на следующий шаг, кому из семьи пора на профосмотр, тема почитать после недавнего лечения, таймер
 * чистки и «Мои зубы». Каждая карточка — только когда к месту; данные — те же ответы «Моей улыбки» и планов (кэш общий).
 * Не загрузилось — остаются таймер и пустота, без ошибок на главной.
 */
export function ForYou({ t, lang, actions }: { t: T; lang: Lang; actions: ForYouActions }) {
  const smile = useQuery({ queryKey: ['patient-smile'], queryFn: () => unwrap(api.GET('/api/patient/smile')) })
  const plans = useQuery({ queryKey: ['patient-plans'], queryFn: () => unwrap(api.GET('/api/patient/plans')) })
  const plan = plans.data?.find((p) => showsProgress(p) && p.progress?.next)
  const due = (smile.data?.checkups ?? []).filter((c) => c.state === 'DUE' && c.canBook)
  const slug = recentTopic(smile.data)
  const topic = topicInfo(slug)
  const teeth = mouthsOf(smile.data, plans.data).some(hasTeeth)
  return (
    <section className="care-for-you" aria-label={t('forYou')}>
      <h2>{t('forYou')}</h2>
      {plan && <PlanProgress plan={plan} t={t} onBook={() => actions.bookNext(plan)} onOpen={() => actions.openPlan(plan.id)} />}
      {due.map((c, i) => (
        <div key={i} className="deposit-card tone-wait care-due">
          <strong>{c.self ? t('fyDue') : t('fyDueOf', { name: c.name ?? '' })}</strong>
          {c.lastVisit && <span className="hint">{t('fyDueHint', { date: dateYear(lang, dateOf(c.lastVisit)) })}</span>}
          <button type="button" className="btn" onClick={() => actions.bookCheckup(c)}>{t('fyBook')}</button>
        </div>
      ))}
      {topic && <CareEntry icon={topic.emoji} title={t('fyLearn', { topic: topic.title[lang] })} hint={t('fyLearnHint')} onClick={() => actions.learn(topic.slug)} />}
      <BrushEntry t={t} onClick={actions.brush} />
      {teeth && <CareEntry icon="🦷" title={t('teethOpen')} hint={t('teethOpenHint')} onClick={actions.teeth} />}
    </section>
  )
}
