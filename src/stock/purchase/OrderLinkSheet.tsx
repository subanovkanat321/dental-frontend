import { useEffect, useState } from 'react'

import { copyText } from '../../lib/clipboard'
import { openLink } from '../../lib/telegram'
import { whatsappUrl } from '../../lib/texts'
import { Sheet } from '../../lab/LabOrderDialog'
import { useOrderLink, type Order } from './api'

/**
 * «Ссылка для поставщика»: новая ссылка на заказ (прежняя перестаёт открываться — секрет хранится только хешем, старую
 * показать нельзя) и письмо с ней — скопировать или открыть WhatsApp поставщика. Нужна, если заказ отметили без WhatsApp,
 * поставщик потерял сообщение или заказ отправлен до ссылок.
 */
export function OrderLinkSheet({ order: o, onClose }: { order: Order; onClose: () => void }) {
  const link = useOrderLink()
  const [copied, setCopied] = useState(false)
  const { mutate } = link
  useEffect(() => {
    mutate(o.id)
  }, [mutate, o.id])
  const text = link.data?.text
  return (
    <Sheet title={`Ссылка для «${o.supplierName}»`} onClose={onClose} className="purchase-link" onSubmit={(e) => e.preventDefault()}>
      <p className="hint">Поставщик откроет заказ без регистрации и отметит «Принял», «В пути», «Доставлено», цены и «нет в наличии». Прежняя ссылка больше не открывается.</p>
      {link.isPending && <p className="hint">…</p>}
      {link.error && <p className="error" role="alert">{link.error.message}</p>}
      {text && <pre className="purchase-text" aria-label="Сообщение поставщику">{text}</pre>}
      <div className="confirm-actions">
        <button type="button" className="btn" onClick={onClose}>Закрыть</button>
        <button type="button" className="btn" disabled={!text} onClick={() => { if (text) void copyText(text).then(setCopied) }}>
          {copied ? 'Скопировано' : 'Скопировать'}
        </button>
        {o.supplierPhone && (
          <button type="button" className="btn primary" data-tone="wa" disabled={!text}
            onClick={() => { if (text) openLink(whatsappUrl(o.supplierPhone!, text)) }}>Отправить в WhatsApp</button>
        )}
      </div>
    </Sheet>
  )
}
