import { useQuery } from '@tanstack/react-query'

import { api, unwrap, type Schemas } from '../../api/client'
import { topicForService, topicInfo } from '../../learn/catalog'
import { addDays, dateOf, todayIn } from '../../lib/time'
import { PaRow } from '../app/ui'
import type { Lang, T } from '../i18n'

type Smile = Schemas['MySmileView']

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
 * «Для вас» на главной: почитать о недавнем лечении, дёсны, «Мои зубы». План лечения и профосмотры — выше, в «Важно»: там то,
 * что требует решения. Не загрузилось — остаются постоянные строки, без ошибок на главной.
 */
export function ForYou({ t, lang, actions }: {
  t: T; lang: Lang
  actions: { teeth: () => void; /** Тема «Для пациента»: /learn/<тема> */ learn: (slug: string) => void }
}) {
  const smile = useQuery({ queryKey: ['patient-smile'], queryFn: () => unwrap(api.GET('/api/patient/smile')) })
  const topic = topicInfo(recentTopic(smile.data))
  return (
    <section className="pa-foryou" aria-label={t('forYou')}>
      <h2>{t('forYou')}</h2>
      {topic && <PaRow icon="doc" tone="treatment" title={t('fyLearn', { topic: topic.title[lang] })} hint={t('fyLearnHint')} onClick={() => actions.learn(topic.slug)} />}
      <PaRow icon="tooth" tone="home" title={t('teethOpen')} hint={t('teethOpenHint')} onClick={actions.teeth} />
      <PaRow icon="help" tone="care" title={t('gumsAsk')} hint={t('gumsAskHint')} onClick={() => actions.learn('gums')} />
    </section>
  )
}
