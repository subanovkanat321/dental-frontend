import { useCallback, useEffect, useState } from 'react'

import type { Schemas } from '../../api/client'
import { signupLink } from '../../lib/brand'
import { keepLabInvite } from '../../lib/labInvite'
import { formatPhone, somText } from '../../lib/time'
import { LangSwitch } from '../LangSwitch'
import { linkDayText } from '../linkPage'
import { ownText, workLine } from './labOwnTexts'
import { getJson, useSiteLang } from '../web'

type Page = Schemas['LabClientViewsClientPage']
type Order = Schemas['LabClientViewsClientOrder']

/** Страница клиники по ссылке из WhatsApp лаборатории (/l#c.<секрет>, V556 бэкенда): все её работы и сколько к оплате. Без входа. */
export function LabClientPage({ token }: { token: string }) {
  const [lang, setLang] = useSiteLang()
  const tr = ownText(lang)
  const [page, setPage] = useState<Page | null>(null)
  const [state, setState] = useState<'loading' | 'ok' | 'gone' | 'offline'>('loading')
  const load = useCallback(() => getJson<Page>(`/web/l/client/${token}`).then(({ status, data }) => {
    if (data) setPage(data)
    setState((was) => data ? 'ok' : status === 0 ? (was === 'ok' ? 'ok' : 'offline') : 'gone')
  }), [token])
  useEffect(() => {
    void load()
    const onVisible = () => { if (document.visibilityState === 'visible') void load() }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [load])
  useEffect(() => { if (page) document.title = `${tr('pageTitle')} — ${page.labName}` }, [page, lang]) // eslint-disable-line react-hooks/exhaustive-deps

  const group = (label: string, list: Order[]) => list.length > 0 && (
    <section className="supplier-card" aria-label={label}>
      <h2>{label} <span className="hint">{list.length}</span></h2>
      <ul className="lab-board">
        {list.map((o) => (
          <li key={o.number} className="lab-task">
            <span className="lab-board-top"><strong>№ {o.number}</strong><span className="supplier-badge">{tr(o.status)}</span></span>
            <span className="lab-board-work">{workLine(o)}</span>
            <span className="hint">{[o.status !== 'DONE' && o.status !== 'SHIPPED' && o.dueOn && tr('due', { date: linkDayText(lang, o.dueOn) }), o.priceSom != null && somText(o.priceSom), o.paid ? tr('paid') : o.paidSom > 0 && tr('paidPart', { paid: somText(o.paidSom), rest: somText(o.priceSom! - o.paidSom) })].filter(Boolean).join(' · ')}</span>
          </li>
        ))}
      </ul>
    </section>
  )
  return (
    <main className="site-page supplier-order lab-order">
      <LangSwitch lang={lang} onChange={setLang} />
      {state === 'loading' && <p className="hint">…</p>}
      {state === 'gone' && <p role="alert">{tr('pageGone')}</p>}
      {state === 'offline' && <p role="alert">{tr('offline')}</p>}
      {state === 'ok' && page && (
        <>
          <header className="supplier-head">
            <h1>{tr('pageTitle')}</h1>
            <p className="hint">{tr('pageFrom', { lab: page.labName, client: page.clientName })}</p>
            <a className="btn supplier-call" href={`tel:+${page.labPhone}`}>📞 {tr('pageCall')} · <span className="num">{formatPhone(page.labPhone)}</span></a>
          </header>
          {page.dueSom > 0 && <p className="supplier-card"><strong>{tr('pageDue', { som: somText(page.dueSom) })}</strong></p>}
          {page.orders.length === 0 && <p className="supplier-card">{tr('pageEmpty')}</p>}
          {group(tr('ready'), page.orders.filter((o) => o.status === 'DONE' || o.status === 'FITTING_READY'))}
          {group(tr('working'), page.orders.filter((o) => o.status === 'ACCEPTED' || o.status === 'IN_WORK'))}
          {group(tr('closed'), page.orders.filter((o) => o.status === 'SHIPPED'))}
          <p className="hint small">{tr('pageKeep')}</p>
          <section className="supplier-card" aria-labelledby="lab-promo">
            <h2 id="lab-promo">{tr('promoTitle')}</h2>
            <p>{tr('promo', { lab: page.labName })}</p>
            <a className="btn primary" href={signupLink('lab')} onClick={() => keepLabInvite(token)}>{tr('promoJoin')}</a>
            <a className="btn" href="/#/lab" onClick={() => keepLabInvite(token)}>{tr('promoHave')}</a>
          </section>
        </>
      )}
    </main>
  )
}
