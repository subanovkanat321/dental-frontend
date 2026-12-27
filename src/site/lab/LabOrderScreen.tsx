import type { ReactNode } from 'react'

import { dateOf, formatPhone, timeOf, todayIn } from '../../lib/time'
import { linkDayText, type LinkLang } from '../linkPage'
import { appText } from './labAppTexts'
import { nextStage } from './labData'
import { LabIcon } from './LabIcon'
import { LabOrderForm } from './LabOrderForm'
import { orderText } from './labOrderTexts'
import { ownText, STATUSES, type OwnStatus } from './labOwnTexts'
import { Stepper } from './LabStage'
import { teethOf } from './labTeethCodes'
import { LabToothMap } from './LabToothMap'
import { LabCard, LabPage } from './LabUi'
import { LabWork } from './LabWork'
import type { OrderPage, useLabOrder } from './useLabOrder'

/**
 * Наряд клиники Tish — один экран и по ссылке из WhatsApp, и в кабинете: слева шаги и что сделать, справа срок, сумма и комментарий.
 * Пациента здесь нет — только код наряда. Статус сохраняется сразу, остальное — «Сохранить». Работу и сроки клиники лаборатория не
 * меняет; отменённый наряд — только слова об отмене, установленный — только чтение.
 */
export function LabOrderScreen({ page, order, lang, back, clinicHref, onSaved, team, children }: {
  page: OrderPage; order: ReturnType<typeof useLabOrder>; lang: LinkLang; back?: { href: string; label: string }
  /** Кабинет: клиника — ссылкой на её страницу */
  clinicHref?: string
  onSaved?: () => void
  /** Кабинет: кто из техников делает */
  team?: ReactNode
  /** Страница по ссылке: что предложить внизу правой колонки */
  children?: ReactNode
}) {
  const ot = orderText(lang)
  const title = ot('order', { n: page.number })
  const save = (status?: OwnStatus) => order.save(status).then((ok) => { if (ok) onSaved?.(); return ok })
  const now = STATUSES.find((s) => s === page.status)
  const next = nextStage({ stage: now ?? 'NEW' })
  const teeth = [...new Set(teethOf([page.teeth, ...page.works.map((w) => w.teeth)].filter(Boolean).join(' ')))]
  const more = [page.doctorName && `${ot('doctor')}: ${page.doctorName}`, page.clinicAddress].filter(Boolean).join(' · ')
  const call = (phone: string, label: string) => <a className="btn" href={`tel:+${phone}`} title={formatPhone(phone)}><LabIcon name="phone" size={18} />{label}</a>
  return (
    <LabPage title={title} tab={`${title} — ${page.clinicName}`} back={back}
      sub={<>{clinicHref ? <a href={clinicHref}>{page.clinicName}</a> : <strong>{page.clinicName}</strong>}{page.sentOn && ` · ${ot('from', { date: linkDayText(lang, page.sentOn) })}`}{more && <><br />{more}</>}</>}
      actions={<>{page.clinicPhone && call(page.clinicPhone, ot('call'))}{page.doctorPhone && call(page.doctorPhone, ot('callDoctor'))}</>}>
      {page.state === 'CANCELLED' ? <><LabCard title={ot('cancelled')} className="supplier-closed"><p>{ot('cancelledHint')}</p></LabCard>{children}</> : (
        <div className="lab-cols is-even is-order">
          <div className="lab-col">
            {page.state === 'FITTED' && <p className="lab-card supplier-done" role="status">{ot('fitted')}</p>}
            {page.state === 'OPEN' && (
              <LabCard title={ot('status')} className="is-status">
                {!now && <p className="hint">{ot('noStatus')}</p>}
                <Stepper lang={lang} today={todayIn()} busy={order.busy || !order.valid} stage={now ?? 'NEW'} dueOn={page.dueOn} onPick={(s) => void save(s)} />
                {next && <button type="button" className="btn primary lab-start-btn" disabled={order.busy || !order.valid} onClick={() => void save(next)}><LabIcon name="check" size={18} />{next === 'ACCEPTED' ? appText(lang)('accept') : ownText(lang)(next)}</button>}
              </LabCard>
            )}
            <LabWork page={page} lang={lang} />
            {teeth.length > 0 && <LabCard title={ot('teeth')}><LabToothMap lang={lang} teeth={teeth} /></LabCard>}
          </div>
          <div className="lab-col">
            <LabOrderForm order={{ ...order, save }} lang={lang} />
            {team}
            {page.updatedAt && <p className="hint small">{ot('updated', { when: `${linkDayText(lang, dateOf(page.updatedAt))}, ${timeOf(page.updatedAt)}` })}</p>}
            {children}
          </div>
        </div>
      )}
    </LabPage>
  )
}
