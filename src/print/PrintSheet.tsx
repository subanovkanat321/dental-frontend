import { useEffect, useRef, useState, type ReactNode, type Ref } from 'react'
import { createPortal } from 'react-dom'

import { useMe } from '../api/me'
import { useBack } from '../lib/back'
import { formatPhone, timeOf } from '../lib/time'
import { canPrint, docDate, type PaperFormat } from './paper'
import './print.css'
import { CloseButton } from '../layout/SheetHead'
import { PortalHost } from '../layout/portalHost'

/**
 * Лист для печати поверх CRM — не отдельная страница: в адресе нет ни имени пациента, ни id.
 * Открылся — сразу окно печати браузера; «🖨 Печать» — ещё раз, ✕ (или Esc) — назад.
 * Шапка — клиника из «О клинике» (название, юрлицо, адрес, телефон), внизу — дата.
 *
 * @param formats есть — переключатель «A4 / Чек 80 мм» (квитанция)
 * @param initialFormat формат при открытии — тот, что выбрали в «🔍 Просмотре»
 * @param tools поля над листом, которые не печатаются (например, «Примечание»)
 * @param sheetRef сам лист (article.print-sheet) — для «📷 Отправить листом»
 * @param ready false — лист ещё собирается (данные с сервера, QR-код): окно печати откроется само, когда он будет готов
 *
 * Окна из `tools` («📷 Отправить листом» у документов) кладут себя внутрь листа печати (PortalHost) — всегда поверх него,
 * даже открытые вместе с ним; Esc при таком окне закрывает окно, а не лист.
 *
 * В Telegram (Mini App) печати нет: лист открывается без окна печати и без «🖨 Печать» — чтобы посмотреть и отправить листом.
 */
export function PrintSheet({ title, onClose, formats = false, initialFormat = 'a4', tools, sheetRef, bare = false, ky = false, ready = true, children }: {
  title: string
  ready?: boolean
  /** Без шапки клиники и подвала: листы наклеек (стерилизация) — на бумаге только сами наклейки */
  bare?: boolean
  /** Лист по-кыргызски: подпись внизу — тоже */
  ky?: boolean
  onClose: () => void
  formats?: boolean
  initialFormat?: PaperFormat
  tools?: ReactNode
  sheetRef?: Ref<HTMLElement>
  children: (format: PaperFormat) => ReactNode
}) {
  const [format, setFormat] = useState<PaperFormat>(initialFormat)
  // Сам слой печати — место для окон из tools (layout/portalHost); пока его нет (первая отрисовка), tools не рисуем
  const [host, setHost] = useState<HTMLDivElement | null>(null)
  const close = useRef(onClose)
  useEffect(() => {
    close.current = onClose
  })
  useBack(onClose)
  useEffect(() => {
    document.body.classList.add('printing')
    // Esc — закрыть лист, а не карточку под ним: перехватываем раньше её обработчика
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      // Открыто окно поверх листа — Esc закроет его (Sheet), лист остаётся
      if (e.target instanceof Element && e.target.closest('.print-root .ui-select-backdrop')) return
      e.stopPropagation()
      close.current()
    }
    window.addEventListener('keydown', onKey, true)
    return () => {
      window.removeEventListener('keydown', onKey, true)
      document.body.classList.remove('printing')
    }
  }, [])
  // Окно печати — один раз: лист перерисовали (вид, язык) — печатают уже кнопкой
  const printed = useRef(false)
  useEffect(() => {
    if (!ready || printed.current || !canPrint()) return
    const timer = window.setTimeout(() => { printed.current = true; window.print() }, 300)
    return () => window.clearTimeout(timer)
  }, [ready])

  const narrow = format === 'receipt'
  return createPortal(
    <div ref={setHost} className="print-root" role="dialog" aria-label={`Печать: ${title}`}>
      {/* Размер бумаги: @page нельзя поставить классом — свой <style> под выбранный формат */}
      <style>{narrow ? '@media print { @page { size: 80mm auto; margin: 3mm } }' : '@media print { @page { size: A4; margin: 12mm } }'}</style>
      <div className="print-toolbar">
        {/* Верхний ряд — заголовок и главное: «Печать» и закрытие (✕ всегда справа); настройки листа — отдельным рядом ниже */}
        <div className="print-head">
          <h2>{title}</h2>
          {formats && (
            <div className="segments" role="group" aria-label="Формат">
              <button type="button" aria-pressed={narrow} onClick={() => setFormat('receipt')}>Чек 80 мм</button>
              <button type="button" aria-pressed={!narrow} onClick={() => setFormat('a4')}>A4</button>
            </div>
          )}
          {canPrint() && <button type="button" className="btn primary" disabled={!ready} onClick={() => window.print()}>🖨 Печать</button>}
          <CloseButton className="print-x" onClick={onClose} />
        </div>
        <div className="print-tools">{host && <PortalHost.Provider value={host}>{tools}</PortalHost.Provider>}</div>
      </div>
      <PaperSheet format={format} sheetRef={sheetRef} bare={bare} ky={ky}>{children(format)}</PaperSheet>
    </div>,
    document.body,
  )
}

/**
 * Сам лист: шапка клиники из «О клинике» (логотип, название, юрлицо, адрес, телефон), содержимое и внизу — дата. Один и тот же
 * в окне печати (PrintSheet) и в «🔍 Просмотре» (DocPreview) — что видно в просмотре, то и выйдет на бумаге.
 */
export function PaperSheet({ format, sheetRef, bare = false, ky = false, children }: { format: PaperFormat; sheetRef?: Ref<HTMLElement>; bare?: boolean; ky?: boolean; children: ReactNode }) {
  const me = useMe()
  const clinic = me.data?.clinic
  const name = clinic?.brandName || clinic?.name || ''
  const now = new Date().toISOString()
  if (bare) return <article ref={sheetRef} className="print-sheet bare">{children}</article>
  return (
    <article ref={sheetRef} className={format === 'receipt' ? 'print-sheet narrow' : 'print-sheet'}>
      <header className={clinic?.logoUrl ? 'doc-head with-logo' : 'doc-head'}>
        {/* Логотип клиники (V368) — «Настройки → О клинике → Логотип» */}
        {clinic?.logoUrl && <img className="doc-logo" src={clinic.logoUrl} alt="" />}
        <div>
          {name && <b>{name}</b>}
          {clinic?.legalName && clinic.legalName !== name && <span>{clinic.legalName}</span>}
        </div>
        <div>
          {clinic?.address && <div>{clinic.address}</div>}
          {(clinic?.phones?.[0] ?? clinic?.whatsappPhone) && <div>{formatPhone(clinic.phones?.[0] ?? clinic.whatsappPhone!)}</div>}
        </div>
      </header>
      {children}
      <footer className="doc-foot">{name ? `${name} · ` : ''}{ky ? `Басылды: ${docDate(now)}, ${timeOf(now)}` : `Распечатано ${docDate(now)} в ${timeOf(now)}`}</footer>
    </article>
  )
}
