import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import { api, unwrap, type ApiError, type Schemas } from '../../api/client'
import { haptic } from '../../lib/telegram'
import { dateOf, timeOf } from '../../lib/time'
import { whatText, whenText } from '../../site/requestText'
import { errorText, type Ctx } from './model'
import { PaIcon } from './ui'

type Mine = Schemas['ClinicRequestsMine'][]
const KEY = ['clinic-requests']

const TEXTS = {
  ru: { wait: 'Ждём ответа клиники', yes: 'Клиника ждёт вас', no: 'Клиника не сможет принять', coming: 'Приду', cancel: 'Отменить', sure: 'Точно отменить?', thanks: 'Клиника знает, что вы придёте', call: 'Позвонить' },
  ky: { wait: 'Клиниканын жообун күтүп жатабыз', yes: 'Клиника сизди күтөт', no: 'Клиника кабыл ала албайт', coming: 'Келем', cancel: 'Баш тартуу', sure: 'Чын эле баш тартасызбы?', thanks: 'Клиника келериңизди билет', call: 'Чалуу' },
}

/**
 * Заявки в клиники не из Tish — на главной рядом с записями (владелец, 2026-12-30: все записи пациента — в одном месте).
 * Появляются у того, кто подключил ответы в Telegram; отменённых и прошедших сервер не отдаёт.
 */
export function ClinicRequestCards({ ctx }: { ctx: Ctx }) {
  const { data } = useQuery<Mine, ApiError>({ queryKey: KEY, queryFn: () => unwrap(api.GET('/api/patient/clinic-requests')) })
  return <>{(data ?? []).map((m) => <Card key={m.id} ctx={ctx} mine={m} />)}</>
}

function Card({ ctx, mine }: { ctx: Ctx; mine: Mine[number] }) {
  const { lang } = ctx
  const t = TEXTS[lang]
  const r = mine.request
  const client = useQueryClient()
  const [asking, setAsking] = useState(false)
  const answer = useMutation<Mine, ApiError, boolean>({
    mutationFn: (coming) => unwrap(api.PUT('/api/patient/clinic-requests/{id}/coming', { params: { path: { id: mine.id } }, body: { coming } })),
    onSuccess: (list) => {
      haptic('success')
      client.setQueryData(KEY, list)
    },
  })
  const confirmed = r.status === 'CONFIRMED'
  const title = confirmed ? t.yes : r.status === 'DECLINED' ? t.no : t.wait
  return (
    <section className="pa-card pa-request" aria-label={`${title}: ${r.clinicName}`}>
      <div className="pa-row-flat">
        <PaIcon icon={confirmed ? 'calendar' : 'hourglass'} tone={confirmed ? 'ok' : 'wait'} />
        <span className="pa-row-text">
          <strong>{title}</strong>
          <span>{[r.clinicName, whatText(lang, r.what)].join(' · ')}</span>
          <span>{r.visitAt ? whenText(lang, dateOf(r.visitAt), timeOf(r.visitAt)) : whenText(lang, r.wishDay, r.wishTime, r.wishPart)}</span>
          {confirmed && r.address && <span>{r.address}</span>}
        </span>
        {r.status !== 'DECLINED' && !asking && <button type="button" className="link" onClick={() => setAsking(true)}>{t.cancel}</button>}
      </div>
      {asking && <button type="button" className="btn" disabled={answer.isPending} onClick={() => answer.mutate(false)}>{t.sure}</button>}
      {confirmed && !asking && (r.coming ? <p className="pa-hint">✓ {t.thanks}</p>
        : <button type="button" className="btn primary" disabled={answer.isPending} onClick={() => answer.mutate(true)}>{t.coming}</button>)}
      {r.phone && r.status !== 'DECLINED' && <a className="btn" href={`tel:+${r.phone}`}>{t.call}</a>}
      {answer.error && <p className="error" role="alert">{errorText(ctx.t, answer.error, ctx.me.clinicContact)}</p>}
    </section>
  )
}
