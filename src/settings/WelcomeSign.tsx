import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'

import { useBack } from '../lib/back'
import { channelLink } from '../lib/channels'
import { useQr } from '../lib/qr'
import { QrSvg } from '../lib/QrSvg'
import { CloseButton } from '../layout/SheetHead'
import { canPrint } from '../print/paper'
import '../print/print.css'
import './welcomeSign.css'

/**
 * Табличка A5 на стойку ресепшн (бэкенд V309): название клиники, QR и предложение «N бонусов за подписку на бота». QR — та же
 * ссылка «QR на ресепшн» (`/c/<код>?from=qr`), что в «Ссылках для записи»: страница клиники передаёт метку в бота
 * (start=c_<код>_qr), и бот начисляет приветственные бонусы один раз, если человек — пациент клиники. Лист поверх CRM:
 * открылся — окно печати браузера; «🖨 Печать» — ещё раз, ✕ или Esc — назад. Данных пациентов на листе нет.
 */
export function WelcomeSign({ clinicName, clinicCode, som, onClose }: { clinicName: string; clinicCode: string; som: number; onClose: () => void }) {
  const link = channelLink(window.location.origin, clinicCode, 'qr')
  const qr = useQr(link)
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
    return () => {
      window.removeEventListener('keydown', onKey, true)
      document.body.classList.remove('printing')
    }
  }, [])
  // Окно печати — когда QR уже нарисован, иначе на бумагу выйдет пустой квадрат
  const ready = qr != null && qr !== 'error'
  useEffect(() => {
    if (!ready || !canPrint()) return
    const timer = window.setTimeout(() => window.print(), 300)
    return () => window.clearTimeout(timer)
  }, [ready])
  return createPortal(
    <div className="print-root" role="dialog" aria-label="Печать: табличка на ресепшн">
      <style>{'@media print { @page { size: A5 portrait; margin: 0 } }'}</style>
      <div className="print-toolbar welcome-sign-toolbar">
        <h2>Табличка A5 на ресепшн</h2>
        {canPrint() && <button type="button" className="btn primary" onClick={() => window.print()}>🖨 Печать</button>}
        <CloseButton className="print-x" onClick={onClose} />
      </div>
      <article className="welcome-sign" aria-label="Табличка на ресепшн">
        <p className="welcome-sign-clinic">{clinicName}</p>
        <p className="welcome-sign-offer"><span aria-hidden="true">🎁</span> {som} бонусов</p>
        <p className="welcome-sign-sub">за подписку на наш Telegram-бот</p>
        <div className="welcome-sign-qr">
          {qr === 'error' ? <p>QR не открылся — обновите страницу.</p> : qr ? <QrSvg qr={qr} label="QR: подписаться на бота клиники" /> : null}
        </div>
        <ol className="welcome-sign-steps">
          <li>Наведите камеру телефона на код</li>
          <li>Откройте бота клиники в Telegram</li>
          <li>Бонусы придут сообщением — спишите их при следующем визите</li>
        </ol>
        <p className="welcome-sign-small">1 бонус = 1 сом скидки. Для пациентов клиники, один раз. В боте — запись, напоминания и ваши бонусы.</p>
      </article>
    </div>,
    document.body,
  )
}
