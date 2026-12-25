import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'

import type { Schemas } from '../api/client'
import { ask } from '../lib/confirm'
import { whatsappUrl } from '../lib/texts'
import { dateOf, somText, todayIn } from '../lib/time'
import { LabOwnClient } from './LabOwnClient'
import { LabOwnPay } from './LabOwnPay'
import { LabOwnRework } from './LabOwnRework'
import { LabGroup, LabSearch } from './LabList'
import { listText, matches, SEARCH_FROM } from './labListTexts'
import { OrderTeam } from './LabTeam'
import { unitsOf } from './labUnits'
import { LabOwnForm, type OrderDraft } from './LabOwnForm'
import { linkDayText, type LinkLang } from './linkPage'
import { nextStatus, orderMessage, owed, ownText, rest, STATUSES, workLine, type OwnClient, type OwnOrder, type OwnStatus } from './labOwnTexts'
import { getJson, patchJson, sendSite, type SiteProblem } from './web'

type Own = Schemas['LabClientViewsOwn']
type View = { kind: 'list' } | { kind: 'form'; was?: OwnOrder; like?: OwnOrder } | { kind: 'order'; id: number }

/**
 * «Мои клиники» кабинета лаборатории (V556 бэкенда): заказы клиник, которых ещё нет в Tish. Кнопка «Готово — написать» — обычная
 * ссылка в WhatsApp с набранным текстом (окно открывает сам телефон, блокировщик не мешает), а состояние сохраняется тем же
 * нажатием. Tish сам этим людям не пишет.
 *
 * start — какой заказ открыть сразу («Срочное» на другой вкладке); top — «Срочное» над списком; onOwn — свежие данные кабинету.
 */
export function LabOwn({ lang, note, start, top, onOwn, onTeam, onFirst }: {
  lang: LinkLang; note?: string; start?: number; top?: (open: (id: number) => void) => ReactNode; onOwn?: (own: Own) => void; onTeam: () => void; onFirst: () => void
}) {
  const tr = ownText(lang)
  const debtors = useRef<HTMLElement>(null)
  const part = (o: OwnOrder) => o.paidSom > 0 ? tr('paidPart', { paid: somText(o.paidSom), rest: somText(rest(o)) }) : null
  const [own, setOwn] = useState<Own | null>(null)
  const [view, setView] = useState<View>(start == null ? { kind: 'list' } : { kind: 'order', id: start })
  const [busy, setBusy] = useState(false)
  const [paying, setPaying] = useState(false)
  const [returning, setReturning] = useState(false)
  const [query, setQuery] = useState('')
  const [problem, setProblem] = useState<SiteProblem | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(() => getJson<Own>('/web/l/own').then(({ data }) => {
    setError(data ? null : ownText(lang)('offline'))
    if (data) {
      setOwn(data)
      onOwn?.(data)
    }
  }), [lang, onOwn])
  useEffect(() => { void load() }, [load])
  // Вернулись из WhatsApp — вдруг клиника уже открыла страницу
  useEffect(() => {
    const onVisible = () => { if (document.visibilityState === 'visible') void load() }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [load])

  const go = (next: View) => {
    setView(next)
    setPaying(false)
    setReturning(false)
    setProblem(null)
    setError(null)
    window.scrollTo(0, 0)
  }
  /** Сохранить и перечитать; ошибку показать на месте. */
  const act = async (run: () => Promise<{ status: number; problem: SiteProblem | null }>): Promise<boolean> => {
    setBusy(true)
    const { status, problem: bad } = await run()
    const ok = status >= 200 && status < 300
    if (ok) await load()
    setBusy(false)
    setError(ok ? null : status === 0 ? tr('offline') : bad?.errors?.[0]?.message ?? bad?.detail ?? tr('failed'))
    return ok
  }
  const save = async (draft: OrderDraft, was?: OwnOrder) => {
    setBusy(true)
    const { status, data, problem: bad } = was ? await patchJson<OwnOrder>(`/web/l/own/orders/${was.id}`, draft) : await sendSite<OwnOrder>('POST', '/web/l/own/orders', draft)
    setBusy(false)
    if (!data) return setProblem(status === 0 ? { detail: tr('offline') } : bad ?? {})
    // Первая клиника — появилась вкладка «Техники»
    if (own?.clients.length === 0) onFirst()
    await load()
    go({ kind: 'order', id: data.id })
  }
  const setStatus = (o: OwnOrder, status: OwnStatus, told: boolean) => act(() => patchJson(`/web/l/own/orders/${o.id}/status`, { status, told }))

  if (!own) return error ? <p role="alert">{error}</p> : <p className="hint">…</p>
  const clients = new Map(own.clients.map((c) => [c.id, c]))
  const lab = own.labName ?? ''
  const write = (o: OwnOrder, c: OwnClient, status: OwnStatus, children: ReactNode, primary = true) => (
    <a className={primary ? 'btn primary lab-write' : 'btn lab-write'} href={whatsappUrl(c.phone, orderMessage(lang, lab, o, status, c.url))} target="_blank" rel="noopener noreferrer"
      onClick={() => void setStatus(o, status, true)}>{children}</a>
  )

  if (view.kind === 'form') return <LabOwnForm lang={lang} own={own} was={view.was} like={view.like} busy={busy} problem={problem} onSave={(d) => void save(d, view.was)} onCancel={() => go(view.was ?? view.like ? { kind: 'order', id: (view.was ?? view.like)!.id } : { kind: 'list' })} />

  const opened = view.kind === 'order' ? own.orders.find((o) => o.id === view.id) : undefined
  const openedClient = opened && clients.get(opened.clientId)
  if (opened && openedClient) {
    const o = opened
    return (
      <>
        <button type="button" className="btn lab-order-back" onClick={() => go({ kind: 'list' })}>← {tr('back')}</button>
        <section className="supplier-card" aria-labelledby="own-order">
          <h2 id="own-order">{tr('order', { n: o.number })} · {openedClient.name}</h2>
          <p><strong>{workLine(o)}</strong></p>
          <p className="hint">{[o.dueOn && tr('due', { date: linkDayText(lang, o.dueOn) }), o.priceSom != null && somText(o.priceSom), o.paidAt ? tr('paid') : part(o), o.rework && tr('reworked')].filter(Boolean).join(' · ')}</p>
          {returning && <LabOwnRework lang={lang} busy={busy} onCancel={() => setReturning(false)}
            onSave={(dueOn) => void act(() => sendSite('POST', `/web/l/own/orders/${o.id}/rework`, { dueOn })).then((ok) => { if (ok) setReturning(false) })} />}
          {paying && <LabOwnPay lang={lang} som={rest(o)} max={rest(o)} busy={busy} onCancel={() => setPaying(false)}
            onPay={(som) => void act(() => sendSite('POST', `/web/l/own/orders/${o.id}/paid`, { som })).then((ok) => { if (ok) setPaying(false) })} />}
          {!paying && !returning && <div className="lab-task-actions">
            <button type="button" className="btn" onClick={() => go({ kind: 'form', was: o })}>{tr('edit')}</button>
            {Boolean(o.priceSom) && !o.paidAt && <button type="button" className="btn" disabled={busy} onClick={() => setPaying(true)}>{tr('takePay')}</button>}
            {o.paidSom > 0 && <button type="button" className="btn" disabled={busy} onClick={() => void ask(tr('unpayAsk', { n: o.number }), { ok: tr('unpay'), cancel: tr('cancel') })
              .then((yes) => { if (yes) void act(() => sendSite('DELETE', `/web/l/own/orders/${o.id}/paid`)) })}>{tr('unpay')}</button>}
            <a className="btn" href={`tel:+${openedClient.phone}`}>{tr('call')}</a>
            <button type="button" className="btn" onClick={() => go({ kind: 'form', like: o })}>{tr('repeat')}</button>
            {(o.status === 'DONE' || o.status === 'SHIPPED' || o.status === 'FITTING_READY') && <button type="button" className="btn" disabled={busy} onClick={() => setReturning(true)}>{tr('rework')}</button>}
          </div>}
        </section>
        <section className="supplier-card" aria-labelledby="own-status">
          <h2 id="own-status">{tr('status')}</h2>
          <div className="lab-order-statuses" role="group" aria-label={tr('status')}>
            {STATUSES.map((s) => <button key={s} type="button" className="btn" aria-pressed={o.status === s} disabled={busy} onClick={() => void setStatus(o, s, false)}>{tr(s)}</button>)}
          </div>
        </section>
        <OrderTeam path={`/web/l/own/orders/${o.id}`} lang={lang} units={unitsOf(o)} open={o.status !== 'SHIPPED'} onTeam={onTeam} />
        <section className="supplier-card" aria-labelledby="own-message">
          <h2 id="own-message">{tr('message')}</h2>
          <p className="lab-message">{orderMessage(lang, lab, o, o.status, openedClient.url)}</p>
          {write(o, openedClient, o.status, <>💬 {tr(o.told === o.status ? 'again' : 'send')}</>, o.told !== o.status)}
          <p className="hint small">{o.told && o.toldAt ? tr('told', { status: tr(o.told as OwnStatus), date: linkDayText(lang, dateOf(o.toldAt)) }) : tr('notTold')}</p>
        </section>
        {error && <p className="error" role="alert">{error}</p>}
        {!o.paidSom && <button type="button" className="btn lab-order-back" disabled={busy} onClick={() => void ask(tr('removeAsk', { n: o.number }), { ok: tr('remove'), cancel: tr('cancel'), danger: true })
          .then(async (yes) => { if (yes && await act(() => sendSite('DELETE', `/web/l/own/orders/${o.id}`))) go({ kind: 'list' }) })}>{tr('remove')}</button>}
      </>
    )
  }

  // Кто должен — первым: деньги важнее алфавита
  const listed = [...own.clients].sort((a, b) => b.dueSom - a.dueSom)
  const { money } = own
  const today = todayIn()
  const row = (o: OwnOrder) => {
    const c = clients.get(o.clientId)
    if (!c) return null
    const next = nextStatus(o)
    const making = next === 'DONE'
    return (
      <li key={o.id} className="lab-own-row">
        <button type="button" className="lab-board-row" onClick={() => go({ kind: 'order', id: o.id })}>
          <span className="lab-board-top"><strong>№ {o.number} · {c.name}</strong><span className="supplier-badge">{tr(o.status)}</span></span>
          <span className="lab-board-work">{workLine(o)}</span>
          <span className="hint">
            {[making && o.dueOn && tr('due', { date: linkDayText(lang, o.dueOn) }), o.priceSom != null && somText(o.priceSom), o.paidAt ? tr('paid') : part(o) ?? (owed(o) && tr('unpaid')), o.rework && tr('reworked')].filter(Boolean).join(' · ')}
            {making && o.dueOn && o.dueOn < today && <span className="error"> · {tr('late')}</span>}
          </span>
          {o.makers && <span className="hint">👤 {o.makers}</span>}
        </button>
        {next && write(o, c, next, <>💬 {tr(`write${next}`)}</>, false)}
      </li>
    )
  }
  const searching = query.trim() !== ''
  const found = searching ? own.orders.filter((o) => matches(query, o.number, clients.get(o.clientId)?.name, workLine(o), o.makers)) : own.orders
  const group = (label: string, list: OwnOrder[], fold = false) => <LabGroup lang={lang} label={label} list={list} row={row} fold={fold && !searching} />
  return (
    <>
      <button type="button" className="btn primary lab-add" onClick={() => go({ kind: 'form' })}>+ {tr('add')}</button>
      {top?.((id) => go({ kind: 'order', id }))}
      {(money.dueSom > 0 || money.monthSom > 0 || money.workingSom > 0) && (
        <section className="supplier-card lab-money" aria-label={tr('owedYou')}>
          <p><span className="hint">{tr('owedYou')}</span><strong className="num">{somText(money.dueSom)}</strong></p>
          {money.dueSom > 0 && <button type="button" className="btn" onClick={() => debtors.current?.scrollIntoView({ behavior: 'smooth' })}>{tr('whoOwes')} ↓</button>}
          <p className="hint">{[money.monthSom > 0 && tr('gotMonth', { som: somText(money.monthSom) }), money.workingSom > 0 && tr('inWorkSom', { som: somText(money.workingSom) })].filter(Boolean).join(' · ')}</p>
        </section>
      )}
      {error && <p className="error" role="alert">{error}</p>}
      {own.orders.length === 0 && own.clients.length === 0 && (
        <section className="supplier-card">
          <h2>{tr('emptyTitle')}</h2>
          <ol className="lab-steps"><li>{tr('empty1')}</li><li>{tr('empty2')}</li><li>{tr('empty3')}</li></ol>
        </section>
      )}
      {own.orders.length >= SEARCH_FROM && <LabSearch lang={lang} value={query} onChange={setQuery} />}
      {searching && found.length === 0 && <p className="supplier-card">{listText(lang)('nothing')}</p>}
      {group(tr('ready'), found.filter((o) => o.status === 'DONE'))}
      {group(tr('working'), found.filter((o) => o.status !== 'DONE' && o.status !== 'SHIPPED'))}
      {group(tr('closed'), found.filter((o) => o.status === 'SHIPPED').toSorted((a, b) => b.id - a.id), true)}
      {own.clients.length > 0 && (
        <section ref={debtors} className="supplier-card" aria-label={tr('clients')}>
          <h2>{tr('clients')}</h2>
          <ul className="lab-board">{listed.map((c) => <LabOwnClient key={`${c.id}-${c.name}-${c.phone}`} lang={lang} lab={lab} client={c} orders={own.orders} payments={own.payments.filter((p) => p.clientId === c.id)} busy={busy} act={act} />)}</ul>
          {lab && <LabNameRow lang={lang} lab={lab} busy={busy} act={act} />}
        </section>
      )}
      {note && <p className="hint small">{note}</p>}
    </>
  )
}

export type Act = (run: () => Promise<{ status: number; problem: SiteProblem | null }>) => Promise<boolean>

function LabNameRow({ lang, lab, busy, act }: { lang: LinkLang; lab: string; busy: boolean; act: Act }) {
  const tr = ownText(lang)
  const [name, setName] = useState<string | null>(null)
  if (name == null) {
    return <div className="lab-payout"><span className="hint">{tr('rename', { name: lab })}</span><button type="button" className="btn small" onClick={() => setName(lab)}>{tr('edit')}</button></div>
  }
  return (
    <form className="lab-task-form" onSubmit={(e) => { e.preventDefault(); void act(() => sendSite('POST', '/web/l/own/name', { name })).then((ok) => { if (ok) setName(null) }) }}>
      <label className="field"><span>{tr('labName')}</span><input value={name} maxLength={80} onChange={(e) => setName(e.target.value)} /></label>
      <div className="lab-task-actions">
        <button type="submit" className="btn primary" disabled={busy || !name.trim()}>{tr('save')}</button>
        <button type="button" className="btn" onClick={() => setName(null)}>{tr('cancel')}</button>
      </div>
    </form>
  )
}

