import { whatsappUrl } from '../../lib/texts'
import { somText } from '../../lib/time'
import { useLab } from './labContext'
import { LabIcon } from './LabIcon'
import { billMessage, type OwnClient } from './labOwnTexts'
import { ownClinicHref } from './labRoute'

/** Кто сколько должен, крупный долг первым; «Напомнить» — WhatsApp с набранным сообщением. */
export function LabDebtors({ clients }: { clients: OwnClient[] }) {
  const { lang, tr, data } = useLab()
  return (
    <ul className="lab-lines">
      {clients.map((c) => (
        <li key={c.id}>
          <a className="lab-debtor" href={ownClinicHref(c.id)}><span>{c.name}</span><strong className="num">{somText(c.dueSom)}</strong></a>
          <a className="btn small lab-next" href={whatsappUrl(c.phone, billMessage(lang, data.own.labName ?? '', data.own.orders, c))} target="_blank" rel="noopener noreferrer"><LabIcon name="whatsapp" size={17} />{tr('remind')}</a>
        </li>
      ))}
    </ul>
  )
}
