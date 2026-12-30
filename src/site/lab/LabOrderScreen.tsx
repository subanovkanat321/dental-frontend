import { useState, type ReactNode } from 'react'

import { LabTalk } from '../../labtalk/LabTalk'
import { siteTalk } from '../../labtalk/labTalkIo'
import { talkText } from '../../labtalk/labTalkTexts'
import { dateOf, formatPhone, timeOf, todayIn } from '../../lib/time'
import { linkDayText, type LinkLang } from '../linkPage'
import { appText } from './labAppTexts'
import { blankText } from './labBlankTexts'
import { nextStage, type Work } from './labData'
import { LabIcon } from './LabIcon'
import { LabOrderForm } from './LabOrderForm'
import { orderText } from './labOrderTexts'
import { ownText, STATUSES, type OwnStatus } from './labOwnTexts'
import { Stepper } from './LabStage'
import { stageText } from './labStageTexts'
import { LabCard, LabPage } from './LabUi'
import { LabWork } from './LabWork'
import type { OrderPage, useLabOrder } from './useLabOrder'

/**
 * Наряд клиники Tish — один экран и по ссылке из WhatsApp, и в кабинете: слева шаги, кто делает и что сделать, справа срок, сумма и переписка.
 * Пациента здесь нет — только код наряда. Статус сохраняется сразу, остальное — «Сохранить». Работу и сроки клиники лаборатория не
 * меняет; отменённый наряд — только слова об отмене, установленный — только чтение.
 */
export function LabOrderScreen({ page, order, lang, back, clinicHref, blankHref, onSaved, onRead, steps, missing, reworks, team, files, children }: {
  page: OrderPage; order: ReturnType<typeof useLabOrder>; lang: LinkLang; back?: { href: string; label: string }
  /** Кабинет: клиника — ссылкой на её страницу */
  clinicHref?: string
  /** Кабинет: бланк наряда с QR */
  blankHref?: string
  onSaved?: (status?: OwnStatus) => void
  /** Прочитали сообщение клиники */
  onRead?: () => void
  /** Кабинет: этапы работы подсказывают следующий шаг */
  steps?: Work['steps']
  /** Кабинет: чего нет в наряде — вопрос уходит в переписку */
  missing?: (ask: (text: string) => void) => ReactNode
  /** Кабинет: почему наряд возвращали */
  reworks?: ReactNode
  /** Кабинет: кто из техников делает */
  team?: ReactNode
  /** Кабинет: фото и файлы наряда */
  files?: ReactNode
  /** Страница по ссылке: что предложить внизу правой колонки */
  children?: ReactNode
}) {
  const ot = orderText(lang)
  const [question, setQuestion] = useState<{ text: string }>()
  const title = ot('order', { n: page.number })
  const save = (status?: OwnStatus) => order.save(status).then((ok) => { if (ok) onSaved?.(status); return ok })
  const now = STATUSES.find((s) => s === page.status)
  const next = nextStage({ stage: now ?? 'NEW', steps })
  const more = [page.doctorName && `${ot('doctor')}: ${page.doctorName}`, page.clinicAddress].filter(Boolean).join(' · ')
  const call = (phone: string, label: string) => <a className="btn" href={`tel:+${phone}`} title={formatPhone(phone)}><LabIcon name="phone" size={18} />{label}</a>
  return (
    <LabPage title={title} tab={`${title} — ${page.clinicName}`} back={back}
      sub={<>{clinicHref ? <a href={clinicHref}>{page.clinicName}</a> : <strong>{page.clinicName}</strong>}{page.sentOn && ` · ${ot('from', { date: linkDayText(lang, page.sentOn) })}`}{more && <><br />{more}</>}</>}
      actions={<>{page.clinicPhone && call(page.clinicPhone, ot('call'))}{page.doctorPhone && call(page.doctorPhone, ot('callDoctor'))}
        {blankHref && page.state === 'OPEN' && <a className="btn" href={blankHref}><LabIcon name="qr" size={18} />{blankText(lang)('blank')}</a>}</>}>
      {page.state === 'CANCELLED' ? <><LabCard title={ot('cancelled')} className="is-bad"><p>{ot('cancelledHint')}</p></LabCard>{children}</> : (
        <div className="lab-cols is-even is-order">
          <div className="lab-col">
            {page.state === 'FITTED' && <p className="lab-card lab-ok" role="status">{ot('fitted')}</p>}
            {page.state === 'OPEN' && (
              <LabCard title={ot('status')} className="is-status">
                {!now && <p className="hint">{ot('noStatus')}</p>}
                <Stepper lang={lang} today={todayIn()} busy={order.busy} stage={now ?? 'NEW'} dueOn={page.dueOn} dueAt={page.dueAt} onPick={(s) => void save(s)} />
                {next && <button type="button" className="btn primary lab-start-btn" disabled={order.busy} onClick={() => void save(next)}><LabIcon name="check" size={18} />{next === 'ACCEPTED' ? appText(lang)('accept') : next === 'IN_WORK' ? stageText(lang)('fitted') : ownText(lang)(next)}</button>}
              </LabCard>
            )}
            {page.state === 'OPEN' && (!now || now === 'ACCEPTED' || now === 'IN_WORK') && missing?.((text) => setQuestion({ text }))}
            {reworks}
            {team}
            <LabWork page={page} lang={lang} />
            {files}
          </div>
          <div className="lab-col">
            <LabOrderForm order={{ ...order, save }} lang={lang} />
            {page.updatedAt && <p className="hint small">{ot('updated', { when: `${linkDayText(lang, dateOf(page.updatedAt))}, ${timeOf(page.updatedAt)}` })}</p>}
            {order.path && <LabCard title={talkText(lang)('title')} className="is-talk"><LabTalk io={siteTalk(`${order.path}/messages`)} lang={lang} side="lab" draft={question} onRead={onRead} /></LabCard>}
            {children}
          </div>
        </div>
      )}
    </LabPage>
  )
}
