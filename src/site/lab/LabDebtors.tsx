import { whatsappUrl } from '../../lib/texts'
import { dateOf, somText } from '../../lib/time'
import { sendSite } from '../web'
import { shortDay } from './labAppTexts'
import { useLab } from './labContext'
import { LabIcon } from './LabIcon'
import { moneyText } from './labMoneyTexts'
import { shortClinic } from './labName'
import { billMessage, type OwnClient } from './labOwnTexts'
import { ownClinicHref } from './labRoute'

/** Кто сколько и с какого времени должен; «Напомнить» — WhatsApp с набранным сообщением. */
export function LabDebtors({ clients }: { clients: OwnClient[] }) {
  const { lang, tr, data, act } = useLab()
  const t = moneyText(lang)
  const day = (at: string) => shortDay(lang, dateOf(at))
  return (
    <ul className="lab-lines">
      {clients.map((c) => (
        <li key={c.id}>
          <a className="lab-debtor" href={ownClinicHref(c.id)}><span title={c.name}>{shortClinic(c.name)}</span><strong className="num">{somText(c.dueSom)}</strong>
            {(c.dueSince || c.remindedAt) && <small className="hint">{[c.dueSince && t('since', { date: day(c.dueSince) }), c.remindedAt && t('reminded', { date: day(c.remindedAt) })].filter(Boolean).join(' · ')}</small>}</a>
          <a className="btn small lab-next" href={whatsappUrl(c.phone, billMessage(lang, data.own.labName ?? '', data.own.orders, c))} target="_blank" rel="noopener noreferrer" onClick={() => void act(() => sendSite('POST', `/web/l/own/clients/${c.id}/reminded`))}><LabIcon name="whatsapp" size={17} />{tr('remind')}</a>
        </li>
      ))}
    </ul>
  )
}
