import { useState } from 'react'

import { ask } from '../lib/confirm'
import { whatsappUrl } from '../lib/texts'
import { dateOf, formatPhone, somText } from '../lib/time'
import type { Act } from './LabOwn'
import { linkDayText, type LinkLang } from './linkPage'
import { billMessage, inviteMessage, ownText, type OwnClient, type OwnOrder } from './labOwnTexts'
import { patchJson, sendSite } from './web'

/** Клиника в списке лаборатории: сколько должна, видела ли страницу, счёт и приглашение в Tish — тоже готовыми сообщениями. */
export function LabOwnClient({ lang, lab, client: c, orders, busy, act }: { lang: LinkLang; lab: string; client: OwnClient; orders: OwnOrder[]; busy: boolean; act: Act }) {
  const tr = ownText(lang)
  const [edit, setEdit] = useState(false)
  const [name, setName] = useState(c.name)
  const [phone, setPhone] = useState(formatPhone(c.phone))
  const path = `/web/l/own/clients/${c.id}`
  const sure = (text: string, ok: string, run: Parameters<Act>[0]) => void ask(text, { ok, cancel: tr('cancel') }).then((yes) => { if (yes) void act(run) })
  return (
    <li>
      <details className="lab-client">
        <summary>
          <span className="lab-board-top"><strong>{c.name}</strong>{c.dueSom > 0 && <span className="supplier-badge is-off">{tr('owes', { som: somText(c.dueSom) })}</span>}</span>
          <span className="hint">{c.inTish ? tr('inTish') : [c.open > 0 && tr('openN', { n: c.open }), c.seenAt ? tr('seen', { date: linkDayText(lang, dateOf(c.seenAt)) }) : tr('notSeen')].filter(Boolean).join(' · ')}</span>
        </summary>
        {edit ? (
          <form className="lab-task-form" onSubmit={(e) => { e.preventDefault(); void act(() => patchJson(path, { name, phone })) }}>
            <label className="field"><span>{tr('name')}</span><input value={name} maxLength={80} onChange={(e) => setName(e.target.value)} /></label>
            <label className="field"><span>{tr('phone')}</span><input type="tel" inputMode="tel" value={phone} maxLength={20} onChange={(e) => setPhone(e.target.value)} /></label>
            <div className="lab-task-actions">
              <button type="submit" className="btn primary" disabled={busy || !name.trim() || !phone.trim()}>{tr('save')}</button>
              <button type="button" className="btn" onClick={() => setEdit(false)}>{tr('cancel')}</button>
            </div>
          </form>
        ) : (
          <div className="lab-task-actions">
            {c.dueSom > 0 && <a className="btn" target="_blank" rel="noopener noreferrer" href={whatsappUrl(c.phone, billMessage(lang, lab, orders, c))}>💬 {tr('bill')}</a>}
            {!c.inTish && c.url && <a className="btn" target="_blank" rel="noopener noreferrer" href={whatsappUrl(c.phone, inviteMessage(lang, lab, c.url))}>💬 {tr('invite')}</a>}
            <a className="btn" href={`tel:+${c.phone}`}>{tr('call')}</a>
            <button type="button" className="btn" onClick={() => setEdit(true)}>{tr('edit')}</button>
            <button type="button" className="btn" disabled={busy} onClick={() => sure(tr('newLinkAsk'), tr('newLink'), () => sendSite('POST', `${path}/link`))}>{tr('newLink')}</button>
            {c.open === 0 && c.dueSom === 0 && <button type="button" className="btn" disabled={busy} onClick={() => sure(tr('removeClientAsk', { name: c.name }), tr('removeClient'), () => sendSite('DELETE', path))}>{tr('removeClient')}</button>}
          </div>
        )}
      </details>
    </li>
  )
}
