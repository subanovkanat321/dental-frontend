import { useMutation, useQuery } from '@tanstack/react-query'

import { api, unwrap, type Schemas } from '../../api/client'
import { dateOf } from '../../lib/time'
import { dateYear, type Lang } from '../i18n'
import type { CT } from './texts'

type Card = Schemas['MyHealthCard']

/**
 * «Моё здоровье» в кабинете: анкета, которую клиника ведёт по пациенту (аллергии, болезни, лекарства) — только своя карточка,
 * только чтение. «Что-то изменилось» открывает одноразовую ссылку на ту же анкету, что присылает бот перед визитом: ответы
 * пациента попадают в карточку с пометкой «пациент, дома по ссылке». Напрямую медкарту не меняем. Нет карточек — раздела нет.
 */
export function Health({ t, lang }: { t: CT; lang: Lang }) {
  const health = useQuery({ queryKey: ['patient-health'], queryFn: () => unwrap(api.GET('/api/patient/health')) })
  const cards = health.data?.cards ?? []
  if (!cards.length) return null
  return (
    <section className="cab-band" id="health" aria-labelledby="cab-health">
      <p className="cab-eyebrow">{t('healthEyebrow')}</p>
      <h2 id="cab-health">{t('healthTitle')}</h2>
      <p className="cab-small">{t('healthHint')}</p>
      <div className="cab-docs">
        {cards.map((c) => <HealthCard key={c.patientId} c={c} many={cards.length > 1} t={t} lang={lang} />)}
      </div>
    </section>
  )
}

function HealthCard({ c, many, t, lang }: { c: Card; many: boolean; t: CT; lang: Lang }) {
  const link = useMutation({
    mutationFn: () => unwrap(api.POST('/api/patient/health/{patientId}/update-link', { params: { path: { patientId: c.patientId } } })),
    onSuccess: ({ url }) => {
      // В Mini App — своим окном Telegram, в браузере — новой вкладкой
      const telegram = window.Telegram?.WebApp
      if (telegram?.openLink) telegram.openLink(url)
      else window.location.assign(url) // после запроса новая вкладка блокируется (iOS Safari, PWA) — открываем в этой
    },
  })
  return (
    <article className="cab-glass cab-doc">
      <span className="cab-card-icon" aria-hidden="true">💚</span>
      <div className="cab-doc-body">
        {many && <h3>{c.clinicName}</h3>}
        {c.entries.length === 0 ? <p className="cab-muted">{t('healthEmpty')}</p> : (
          <ul className="cab-health-list">
            {c.entries.map((e, i) => <li key={i}><strong>{e.title}</strong>{e.text ? `: ${e.text}` : ''}</li>)}
          </ul>
        )}
        {c.updatedAt && <p className="cab-small">{t('healthUpdated', { date: dateYear(lang, dateOf(c.updatedAt)) })}</p>}
        {link.isError && <p className="cab-small" role="alert">{t('healthError')}</p>}
      </div>
      <button type="button" className="cab-btn small" disabled={link.isPending} onClick={() => link.mutate()}>
        {c.updatedAt || c.entries.length ? t('healthChange') : t('healthFill')}
      </button>
    </article>
  )
}
