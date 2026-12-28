import { useState } from 'react'

import type { Schemas } from '../../api/client'
import { LineIcon } from '../../layout/LineIcon'
import { dateOf, somText } from '../../lib/time'
import { ToothGlyph } from '../../medical/ToothGlyph'
import type { ToothState } from '../../medical/toothStates'
import { ServiceDialog } from '../cabinet/ServiceDialog'
import { storyOf } from '../cabinet/serviceStory'
import { cabinetText, toothStateText } from '../cabinet/texts'
import { dateYear } from '../i18n'
import { useInClinic } from './data'
import { errorText, type Ctx } from './model'
import { callName } from './names'
import type { Past } from './people'
import { RateVisit } from './RateVisit'
import { useReceipt } from './Receipt'
import { PaAction, PaDay } from './ui'

/**
 * Прошедший приём: когда и что, какие зубы лечили, сколько оплачено; «Записаться снова» к тому же врачу, рекомендации врача,
 * «Что это было — в 3D», квитанция и оценка. Оплата — только у своих приёмов: чужие квитанции сервер не отдаёт.
 */
export function PastCard({ ctx, v, who, payment }: { ctx: Ctx; v: Past; who: boolean; payment?: Schemas['PatientDocumentsPayment'] }) {
  const { t, lang, me } = ctx
  const ct = cabinetText(lang)
  const [tips, setTips] = useState(false)
  const [story3d, setStory3d] = useState(false)
  const again = useInClinic(ctx)
  const receipt = useReceipt(payment, ct)
  const story = storyOf(v.serviceName)
  const teeth = v.teeth ?? []
  const service = v.serviceName || t('defaultService')
  const canBook = v.clinic.canBook || v.clinic.current
  return (
    <li>
      <article className="pa-card pa-past">
        <header>
          <PaDay startAt={v.startAt!} lang={lang} tone="past" />
          <div className="pa-row-text">
            <h3>{service}</h3>
            <p className="pa-hint"><time dateTime={v.startAt}>{dateYear(lang, dateOf(v.startAt!))}</time>{[v.doctorName, v.clinic.name].filter(Boolean).map((x) => ` · ${x}`).join('')}</p>
            {(who || payment) && (
              <p className="pa-visit-tags">
                {who && <span className="pa-tag"><LineIcon name="user" size={13} />{v.self ? t('forMe') : callName(v.patientName)}</span>}
                {payment && payment.paidSom > 0 && <span className="pa-tag is-ok">{t('paPaid', { sum: somText(payment.paidSom) })}</span>}
                {payment && payment.debtSom > 0 && <span className="pa-tag is-wait">{t('paDebtLeft', { sum: somText(payment.debtSom) })}</span>}
              </p>
            )}
          </div>
        </header>
        {teeth.length > 0 && (
          <ul className="pa-teeth" aria-label={ct('teeth')}>
            {teeth.map((x) => (
              <li key={x.number} title={`${x.number} — ${toothStateText(lang, x.state)}`}>
                <ToothGlyph number={x.number} state={(x.state ?? 'HEALTHY') as ToothState} className="pa-tooth" />
                <span><b>{x.number}</b> {toothStateText(lang, x.state)}</span>
              </li>
            ))}
          </ul>
        )}
        <div className="pa-actions">
          {canBook && (
            <PaAction icon="repeat" label={t('paAgainTo', { service, doctor: v.doctorName ?? '' })} disabled={again.isPending}
              onClick={() => again.mutate({ clinicId: v.clinic.clinicId, here: v.clinic.current, to: { name: 'book', serviceId: v.serviceTypeId, doctorId: v.doctorId, forName: v.self ? undefined : v.patientName } })}>
              {t('paAgain')}</PaAction>
          )}
          {v.report && <PaAction icon="note" expanded={tips} onClick={() => setTips((o) => !o)}>{tips ? ct('tipsHide') : ct('tips')}</PaAction>}
          {receipt.button}
          {story && <PaAction icon="tooth" onClick={() => setStory3d(true)}>{ct('story3d')}</PaAction>}
        </div>
        {again.error && <p className="error" role="alert">{errorText(t, again.error, me.clinicContact)}</p>}
        {v.report && tips && <p className="pa-report">{v.report}</p>}
        {receipt.sheet}
        {story && story3d && <ServiceDialog story={story} t={ct} onClose={() => setStory3d(false)} />}
        {v.canRate && <RateVisit id={v.id} t={ct} />}
      </article>
    </li>
  )
}
