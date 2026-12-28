import { LineIcon } from '../../layout/LineIcon'
import { whenAt } from '../i18n'
import { useInClinic } from './data'
import { errorText, type Ctx } from './model'
import { callName } from './names'
import type { Soon } from './people'
import { PaDay, PaStatus } from './ui'
import { atTime } from './when'

/** Приём впереди строкой: листок календаря, время и услуга, врач и клиника, кому. Нажатие — подробности (в другой клинике — сначала выбираем её). */
export function SoonCard({ ctx, s, who = false }: { ctx: Ctx; s: Soon; who?: boolean }) {
  const { t, lang, me } = ctx
  const open = useInClinic(ctx)
  const service = s.serviceName || t('defaultService')
  return (
    <li>
      <button type="button" className="pa-visit" disabled={open.isPending} onClick={() => open.mutate({ clinicId: s.clinicId, here: s.here, to: { name: 'booking', id: s.id } })}>
        <PaDay startAt={s.startAt} lang={lang} />
        <span className="pa-visit-text">
          <span className="sr-only">{whenAt(lang, s.startAt)}. </span>
          <strong><span className="num" aria-hidden="true">{atTime(t, s.startAt)} · </span>{service}</strong>
          <span className="pa-hint">{[s.doctorName, s.clinicName].filter(Boolean).join(' · ')}</span>
          <span className="pa-visit-tags">
            {(who || !s.self) && <span className="pa-tag"><LineIcon name="user" size={13} />{s.self ? t('forMe') : callName(s.name)}</span>}
            <PaStatus status={s.status} t={t} />
            {!s.here && <span className="pa-tag">{t('paOtherClinic')}</span>}
          </span>
        </span>
        <LineIcon name="next" size={18} className="line-ico pa-chevron" />
      </button>
      {open.error && <p className="error" role="alert">{errorText(t, open.error, me.clinicContact)}</p>}
    </li>
  )
}
