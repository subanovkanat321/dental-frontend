import { useState } from 'react'

import { copyText } from '../lib/clipboard'
import { inTelegram } from '../lib/telegram'
import { whatsappUrl } from '../lib/texts'
import { formatPhone } from '../lib/time'
import { useBoardLink, type Lab } from './api'
import { Sheet } from './LabOrderDialog'
import { tishInvite } from './text'

/**
 * «Ссылка на наряды» (2026-12-24, V546 бэкенда): одна постоянная ссылка лаборатории на все её работы от клиники — без
 * регистрации и без пациентов. Секрет хранится хешем, показать прежнюю ссылку нельзя: если она уже есть, новую делаем
 * только по кнопке — иначе техник потерял бы свою.
 */
export function BoardLinkDialog({ lab, onClose }: { lab: Lab; onClose: () => void }) {
  const link = useBoardLink()
  const [copied, setCopied] = useState<boolean | null>(null)
  const url = link.data?.url
  const phone = lab.whatsapp ?? lab.phone
  const wa = url && phone ? whatsappUrl(phone, `Здравствуйте! Все наши наряды — по одной ссылке: статус, срок и сумму отмечайте там же. ${url}\n\n${tishInvite(lab)}`.trim()) : null
  return (
    <Sheet title={`Ссылка на наряды: ${lab.name}`} onClose={onClose} onSubmit={(e) => { e.preventDefault(); onClose() }} className="lab-send-sheet">
      <p>Одна постоянная ссылка на все работы, которые вы отправили в «{lab.name}». Техник открывает её без регистрации и отмечает статус, срок и сумму.</p>
      <p className="hint small">
        {phone ? `Или техник входит сам на tish.kg/l — по номеру ${formatPhone(phone)}, через Telegram.` : 'Укажите номер лаборатории — и техник сможет входить сам на tish.kg/l, через Telegram.'}
      </p>
      <p className="hint small">Пациентов по ссылке не видно — только код наряда.</p>
      {url ? (
        <div className="lab-send">
          <div className="field"><input className="lab-link-url" readOnly value={url} aria-label="Ссылка на все наряды" onFocus={(e) => e.currentTarget.select()} /></div>
          <div className="row lab-send-actions">
            {wa && <a className="btn primary" data-tone="wa" href={wa} target="_blank" rel="noopener noreferrer" onClick={inTelegram(wa)}>Отправить в WhatsApp</a>}
            <button type="button" className={wa ? 'btn' : 'btn primary'} onClick={() => void copyText(url).then(setCopied)}>{copied ? 'Скопировано' : 'Скопировать ссылку'}</button>
          </div>
          {copied === false && <p className="error" role="alert">Не скопировалось — выделите ссылку и скопируйте вручную.</p>}
        </div>
      ) : (
        <>
          {lab.boardLink && <p className="warning small" role="status">Ссылка уже есть у лаборатории. Сделаете новую — прежняя перестанет открываться.</p>}
          <button type="button" className={lab.boardLink ? 'btn' : 'btn primary'} disabled={link.isPending} onClick={() => link.mutate(lab.id)}>
            {lab.boardLink ? 'Сделать новую ссылку' : 'Сделать ссылку'}
          </button>
        </>
      )}
      {link.error && <p className="error" role="alert">{link.error.message}</p>}
      <div className="confirm-actions"><button type="submit" className="btn">Готово</button></div>
    </Sheet>
  )
}
