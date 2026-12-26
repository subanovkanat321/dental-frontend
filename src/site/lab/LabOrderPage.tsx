import { lazy, Suspense, useEffect, useState } from 'react'

import { dateOf, formatPhone, timeOf } from '../../lib/time'
import { LangSwitch } from '../LangSwitch'
import { linkDayText as dayText } from '../linkPage'
import { SiteBg } from '../SiteBg'
import { useSiteLang } from '../web'
import { boardToken, clientToken, xrayToken } from '../xrayToken'
import { LabBoard } from './LabBoard'
import { LabClientPage } from './LabClientPage'
import { LabOrderForm } from './LabOrderForm'
import { orderText } from './labOrderTexts'
import { STATUSES } from './labOwnTexts'
import { isCabinet } from './labRoute'
import { LabWork } from './LabWork'
import { useLabOrder } from './useLabOrder'

// Кабинет — отдельным куском: страницу по ссылке из WhatsApp открывают с телефона, лишнее ей не нужно
const LabCabinet = lazy(() => import('./LabCabinet').then((m) => ({ default: m.LabCabinet })))

/**
 * /l — всё, что видит зубная лаборатория: без секрета — её кабинет (LabCabinet), со ссылкой из WhatsApp — наряд, список нарядов
 * одной клиники или страница клиники.
 *
 * Наряд по ссылке (V338 бэкенда): /l#<секрет>. Без входа — техники открывают с телефона. Видно: клиника, адрес, телефон клиники,
 * врач (и его телефон, если клиника указала), номер и дата, пациент — ТОЛЬКО код наряда «П-0012» (и «Ж, 40–50», если клиника
 * вписала), работа, зубы по FDI, материал, цвет, срок, примерка и комментарий клиники. Отметить: статус (сохраняется сразу), свой
 * срок готовности, сумму за работу и комментарий («Сохранить»). Работу и сроки клиники лаборатория не меняет. Отменённый
 * клиникой — «Заказ отменён клиникой»; установленная работа — только чтение. Поля 44–48px и шрифт 16px — как у страницы
 * поставщика (стили supplier-*).
 */
export function LabOrderPage() {
  // Вкладка /l уже открыта, а техник вставил в неё новую ссылку: меняется только «#…», страница сама не перезагружается
  const [hash, setHash] = useState(window.location.hash)
  useEffect(() => {
    const changed = () => setHash(window.location.hash)
    window.addEventListener('hashchange', changed)
    return () => window.removeEventListener('hashchange', changed)
  }, [])
  if (isCabinet(hash)) return <Suspense fallback={null}><LabCabinet /></Suspense>
  const board = boardToken(hash)
  const client = clientToken(hash)
  const token = xrayToken(hash)
  return (
    <>
      <SiteBg />
      {client ? <LabClientPage key={client} token={client} /> : board ? <LabBoard key={board} token={board} /> : <LabOrder key={hash} path={token && `/web/l/${token}`} />}
    </>
  )
}

/** Один наряд: по своей ссылке или из списка клиники (onBack). path — адрес данных; null — ссылка битая. */
export function LabOrder({ path, onBack }: { path: string | null; onBack?: () => void }) {
  const [lang, setLang] = useSiteLang()
  const tr = orderText(lang)
  const order = useLabOrder(path, lang)
  const { page, state, busy, valid, save } = order
  useEffect(() => {
    if (page) document.title = `${tr('order', { n: page.number })} — ${page.clinicName}`
  }, [page, lang]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <main className="site-page supplier-order lab-order lab-wide">
      <LangSwitch lang={lang} onChange={setLang} />
      {onBack && <button type="button" className="btn lab-order-back" onClick={onBack}>← {tr('all')}</button>}
      {state === 'loading' && <p className="hint">…</p>}
      {state === 'gone' && <p role="alert">{tr('gone')}</p>}
      {state === 'offline' && <p role="alert">{tr('offline')}</p>}
      {state === 'ok' && page && (
        <>
          <header className="supplier-head">
            <p className="supplier-clinic">{page.clinicName}</p>
            <h1>
              {tr('order', { n: page.number })}{' '}
              {page.sentOn && <span className="hint">{tr('from', { date: dayText(lang, page.sentOn) })}</span>}
            </h1>
            {page.clinicAddress && <p className="hint">{page.clinicAddress}</p>}
            {page.doctorName && <p><span className="hint">{tr('doctor')}:</span> {page.doctorName}</p>}
            <div className="lab-order-calls">
              {page.clinicPhone && (
                <a className="btn supplier-call" href={`tel:+${page.clinicPhone}`}>📞 {tr('call')} · <span className="num">{formatPhone(page.clinicPhone)}</span></a>
              )}
              {page.doctorPhone && (
                <a className="btn supplier-call" href={`tel:+${page.doctorPhone}`}>📞 {tr('callDoctor')} · <span className="num">{formatPhone(page.doctorPhone)}</span></a>
              )}
            </div>
          </header>

          {page.state === 'CANCELLED' && (
            <section className="supplier-card supplier-closed" role="status">
              <h2>{tr('cancelled')}</h2>
              <p>{tr('cancelledHint')}</p>
            </section>
          )}
          {page.state === 'FITTED' && <p className="supplier-card supplier-done" role="status">{tr('fitted')}</p>}

          {page.state !== 'CANCELLED' && (
            <>
              <LabWork page={page} lang={lang} />
              {page.state === 'OPEN' ? (
                <section className="supplier-card" aria-labelledby="lab-status">
                  <h2 id="lab-status">{tr('status')}</h2>
                  <div className="lab-order-statuses" role="group" aria-label={tr('status')}>
                    {STATUSES.map((s) => (
                      <button key={s} type="button" className="btn" aria-pressed={page.status === s} disabled={busy || !valid}
                        onClick={() => void save(s)}>{tr(s)}</button>
                    ))}
                  </div>
                  {!page.status && <p className="hint">{tr('noStatus')}</p>}
                </section>
              ) : page.status && <p><span className="supplier-badge">{tr(page.status as 'DONE')}</span></p>}
              <LabOrderForm order={order} lang={lang} />
              {page.updatedAt && <p className="hint">{tr('updated', { when: `${dayText(lang, dateOf(page.updatedAt))}, ${timeOf(page.updatedAt)}` })}</p>}
            </>
          )}
        </>
      )}
      <footer className="supplier-promo">
        <a href="/">{tr('promo')}</a>
      </footer>
    </main>
  )
}
