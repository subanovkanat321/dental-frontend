import { useMutation, useQueryClient } from '@tanstack/react-query'

import { api, unwrap, type ApiError, type Schemas } from '../../api/client'
import { EmptyState } from '../../layout/EmptyState'
import { Loading } from '../../layout/Loading'
import { download } from '../../lib/download'
import { haptic } from '../../lib/telegram'
import { PlanView } from '../PlanView'
import { usePlans } from './data'
import { errorText, type Ctx } from './model'
import { useBookNext } from './useBookNext'

type Offer = Schemas['PlanOffersPatientPlan']

/**
 * «План лечения» (V140): план, который врач отправил пациенту, — этапы и цены, «Согласен», «Есть вопрос», «Записаться». Согласие и
 * вопрос — врачу уведомлением. Планов несколько (разные клиники, ребёнок) — id выбранного; без него (кнопка бота) — последний.
 */
export function Plan({ ctx, id }: { ctx: Ctx; id?: number }) {
  const { me, t, lang } = ctx
  const client = useQueryClient()
  const plans = usePlans()
  const plan = (id != null ? plans.data?.find((p) => p.id === id) : undefined) ?? plans.data?.[0]
  const next = useBookNext(ctx)
  // variant — выбранный вариант плана (V254), если врач прислал несколько
  const answer = useMutation<Offer, ApiError, { kind: 'agree' | 'question'; variant?: number }>({
    mutationFn: ({ kind, variant }) => unwrap(kind === 'agree'
      ? api.POST('/api/patient/plans/{id}/agree', { params: { path: { id: plan!.id }, query: variant != null ? { variant } : undefined } })
      : api.POST('/api/patient/plans/{id}/question', { params: { path: { id: plan!.id } } })),
    onSuccess: (fresh) => {
      haptic('success')
      client.setQueryData(['patient-plans'], (old?: Offer[]) => (old ?? []).map((p) => (p.id === fresh.id ? fresh : p)))
    },
    onError: () => haptic('error'),
  })
  const failed = next.error ? errorText(t, next.error, me.clinicContact)
    : answer.error ? (answer.error.status === 404 ? t('planGone') : errorText(t, answer.error, me.clinicContact)) : null
  return (
    <section className="screen pa-page pa-plan-page">
      {plans.isPending && <Loading text={t('loading')} offlineText={t('offlineWait')} />}
      {plans.error && <p className="error" role="alert">{errorText(t, plans.error, me.clinicContact)}</p>}
      {plans.isSuccess && !plan && <><h1>{t('planTitle')}</h1><EmptyState title={t('paNoTreat')}>{t('planNone')}</EmptyState></>}
      {plan && (
        <PlanView plan={plan} t={t} lang={lang} busy={answer.isPending || next.busy} onAgree={(variant) => answer.mutate({ kind: 'agree', variant })} onAsk={() => answer.mutate({ kind: 'question' })}
          onBook={() => ctx.go({ name: 'book', forName: plan.forName })} onBookNext={() => void next.start(plan)}
          onFile={(f) => download(`/api/patient/plans/${plan.id}/files/${f.id}`, `plan-etap-${f.stage}.pdf`)} error={failed} />
      )}
    </section>
  )
}
