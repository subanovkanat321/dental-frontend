import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

import { useBack } from '../lib/back'
import { CloseButton } from '../layout/SheetHead'
import { somText } from '../lib/time'
import { codeText, dateText, type Gift } from './gift'
import { canPrint } from './paper'
import './brave.css'


/**
 * Подарочный сертификат (GROWTH-IDEAS, идея 8): лист A5 поверх CRM, как «Смелый пациент». Первый этап — аванс-подарок
 * пациенту (V243); второй (V465, «Касса» → «Сертификаты») — «на предъявителя»: на листе код и срок, при погашении сумма
 * переходит в аванс получателя. Касса — в день покупки, выручка — когда аванс потратят на приём.
 * Имена можно поправить прямо на листе. В адресе ни имени, ни id; открылся — окно печати.
 */
export function GiftSheet({ gift, clinic, onClose }: { gift: Gift; clinic: string; onClose: () => void }) {
  const [to, setTo] = useState(gift.to)
  const [from, setFrom] = useState(gift.from)
  const close = useRef(onClose)
  useEffect(() => {
    close.current = onClose
  })
  useBack(onClose)
  useEffect(() => {
    document.body.classList.add('printing')
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      close.current()
    }
    window.addEventListener('keydown', onKey, true)
    const timer = canPrint() ? window.setTimeout(() => window.print(), 400) : 0
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('keydown', onKey, true)
      document.body.classList.remove('printing')
    }
  }, [])
  return createPortal(
    <div className="print-root" role="dialog" aria-label="Печать: подарочный сертификат">
      <style>{'@media print { @page { size: A5 landscape; margin: 0 } }'}</style>
      <div className="print-toolbar">
        <h2>Подарочный сертификат</h2>
        <label className="field brave-name-field"><span>Кому</span>
          <input value={to} maxLength={40} onChange={(e) => setTo(e.target.value)} /></label>
        <label className="field brave-name-field"><span>От кого (можно пусто)</span>
          <input value={from} maxLength={40} onChange={(e) => setFrom(e.target.value)} /></label>
        {canPrint()
          ? <button type="button" className="btn primary" onClick={() => window.print()}>🖨 Печать</button>
          : <p className="hint small">Печать — с компьютера.</p>}
        <CloseButton className="print-x" onClick={onClose} />
      </div>
      <article className="brave-sheet gift-sheet" aria-label="Подарочный сертификат">
        <div className="brave-frame">
          <p className="brave-kicker">{clinic}</p>
          <h1 className="brave-title">Подарочный сертификат</h1>
          <p className="gift-sum num">{somText(gift.amountSom)}</p>
          <p className="brave-for">для</p>
          <p className="brave-child">{to.trim() || ' '}</p>
          {from.trim() ? <p className="brave-why">с любовью от {from.trim()}</p> : gift.free && <p className="brave-why">подарок от нашей клиники</p>}
          {gift.code && (
            <p className="gift-code">Код <b className="num">{codeText(gift.code)}</b>{gift.until ? ` · действует до ${dateText(gift.until)}` : ''}</p>
          )}
          <div className="brave-foot">
            <span>{gift.date}</span>
            <span className="brave-stars" aria-hidden="true">★ ★ ★</span>
            <span>{gift.free ? 'Покажите код в клинике — сумма вычтется из счёта за лечение' : gift.code ? 'Покажите код в клинике — сумма зачтётся в оплату лечения' : 'Сумма зачтётся в оплату лечения'}</span>
          </div>
        </div>
      </article>
    </div>,
    document.body,
  )
}
