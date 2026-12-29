import { useMutation, useQuery } from '@tanstack/react-query'

import { api, unwrap, type Schemas } from '../../api/client'
import { openLink, telegram } from '../../lib/telegram'
import { telegramHears } from '../../lib/telegramBridge'
import { dateOf } from '../../lib/time'
import type { CT } from '../cabinet/texts'
import { dateYear, type Lang } from '../i18n'
import { PaCard } from './ui'

type Card = Schemas['MyHealthCard']

/**
 * «Моё здоровье»: анкета, которую клиника ведёт по пациенту (аллергии, болезни, лекарства) — только своя карточка и только
 * чтение. «Что-то изменилось» открывает одноразовую ссылку на ту же анкету, что присылает бот перед визитом: ответы пациента
 * попадают в карточку с пометкой «пациент, дома по ссылке». Напрямую медкарту не меняем. Нет карточек — раздела нет.
 */
export function Health({ t, lang }: { t: CT; lang: Lang }) {
  const health = useQuery({ queryKey: ['patient-health'], queryFn: () => unwrap(api.GET('/api/patient/health')) })
  const cards = health.data?.cards ?? []
  if (!cards.length) return null
  return (
    <PaCard title={t('healthTitle')} icon="heart" tone="care" hint={t('healthHint')}>
      {cards.map((c) => <HealthCard key={c.patientId} c={c} many={cards.length > 1} t={t} lang={lang} />)}
    </PaCard>
  )
}

function HealthCard({ c, many, t, lang }: { c: Card; many: boolean; t: CT; lang: Lang }) {
  const link = useMutation({
    mutationFn: () => unwrap(api.POST('/api/patient/health/{patientId}/update-link', { params: { path: { patientId: c.patientId } } })),
    onSuccess: ({ url }) => {
      // В Mini App — своим окном Telegram, в браузере — новой вкладкой
      if (telegram() && telegramHears()) openLink(url)
      else window.location.assign(url) // после запроса новая вкладка блокируется (iOS Safari, PWA) — открываем в этой
    },
  })
  return (
    <article className="pa-inset">
      {many && <h3>{c.clinicName}</h3>}
      {c.entries.length === 0 ? <p className="pa-hint">{t('healthEmpty')}</p> : (
        <ul className="pa-dots">
          {c.entries.map((e, i) => <li key={i}><strong>{e.title}</strong>{e.text ? `: ${e.text}` : ''}</li>)}
        </ul>
      )}
      {c.updatedAt && <p className="pa-hint">{t('healthUpdated', { date: dateYear(lang, dateOf(c.updatedAt)) })}</p>}
      {link.isError && <p className="error" role="alert">{t('healthError')}</p>}
      <button type="button" className="btn small" disabled={link.isPending} onClick={() => link.mutate()}>
        {c.updatedAt || c.entries.length ? t('healthChange') : t('healthFill')}
      </button>
    </article>
  )
}
