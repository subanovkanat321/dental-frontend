import { useMutation, useQueryClient } from '@tanstack/react-query'

import { api, unwrap, type ApiError, type Schemas } from '../../api/client'
import { haptic } from '../../lib/telegram'
import { wishText } from '../timeWish'
import { errorText, type Ctx, type Me } from './model'
import { PaIcon } from './ui'

/**
 * Заявки «Подберите мне время» — «Ждёт подбора времени»: что, какой день и часть дня, для кого (родственник — с именем);
 * «Отменить заявку». Это не запись, поэтому отдельными карточками рядом с записями.
 */
export function TimeRequestCard({ ctx }: { ctx: Ctx }) {
  const { me } = ctx
  // Старый ответ сервера — только своя заявка
  const all = me.timeRequests ?? (me.timeRequest ? [me.timeRequest] : [])
  return <>{all.map((r) => <OneTimeRequest key={r.id} ctx={ctx} r={r} />)}</>
}

function OneTimeRequest({ ctx, r }: { ctx: Ctx; r: Schemas['BookingViewsTimeRequest'] }) {
  const { me, t, lang } = ctx
  const client = useQueryClient()
  const cancel = useMutation<unknown, ApiError>({
    mutationFn: () => unwrap(api.DELETE('/api/patient/time-request', { params: { query: r.patientName ? { patientId: r.patientId } : {} } })),
    onSuccess: () => {
      haptic('success')
      client.setQueryData<Me>(['me'], (old) => (old ? {
        ...old, timeRequest: r.patientName ? old.timeRequest : undefined, timeRequests: (old.timeRequests ?? []).filter((x) => x.id !== r.id),
      } : old))
      ctx.reload(t('askCancelled'), ctx.screen)
    },
  })
  return (
    <section className="pa-card pa-request" aria-label={t('askWaiting')}>
      <div className="pa-row-flat">
        <PaIcon icon="hourglass" tone="wait" />
        <span className="pa-row-text">
          <strong>{t('askWaiting')}</strong>
          <span>{[r.patientName, r.serviceName || t('defaultService'), r.doctorName].filter(Boolean).join(' · ')}</span>
          <span>{wishText(t, lang, r.date, r.part)}</span>
        </span>
        <button type="button" className="link" disabled={cancel.isPending} onClick={() => cancel.mutate()}>{t('askCancel')}</button>
      </div>
      <p className="pa-hint">{t('askWaitingHint')}</p>
      {cancel.error && <p className="error" role="alert">{errorText(t, cancel.error, me.clinicContact)}</p>}
    </section>
  )
}
