import { useCallback, useEffect, useState } from 'react'

import type { Schemas } from '../../api/client'
import { LabTalk, TalkBadge } from '../../labtalk/LabTalk'
import { siteTalk } from '../../labtalk/labTalkIo'
import { talkText } from '../../labtalk/labTalkTexts'
import { signupLink } from '../../lib/brand'
import { labCalled, quoteClinic } from '../../lib/clinicName'
import { keepLabInvite } from '../../lib/labInvite'
import { labPath } from '../../lib/labSite'
import { whatsappUrl } from '../../lib/texts'
import { dateOf, formatPhone, somText, todayIn } from '../../lib/time'
import { getJson, useSiteLang } from '../web'
import { appText, shortDay } from './labAppTexts'
import { dueFirst } from './labData'
import { LabIcon } from './LabIcon'
import { LabLink, LinkRow, type LinkState } from './LabLink'
import { LabGroup } from './LabList'
import { hasBreakdown, ownText, workLine, workSum, workText } from './labOwnTexts'
import { DueBadge } from './LabStage'
import { LabCard, LabEmpty, LabPage } from './LabUi'

type Page = Schemas['LabClientViewsClientPage']
type Order = Schemas['LabClientViewsClientOrder']

/** Работа готова или отдана, а заплатили не всё. */
const owes = (o: Order) => (o.status === 'DONE' || o.status === 'SHIPPED') && !o.paid && Boolean(o.priceSom)

/**
 * Страница клиники по ссылке из WhatsApp лаборатории (/l#c.<секрет>, V556 бэкенда): сколько к оплате, что готово, что делают и что
 * уже отдали. Без входа; вернулись на вкладку — данные свежие.
 */
export function LabClientPage({ token }: { token: string }) {
  const [lang, setLang] = useSiteLang()
  const tr = ownText(lang)
  const app = appText(lang)
  const [page, setPage] = useState<Page | null>(null)
  const [state, setState] = useState<LinkState>('loading')
  const [talking, setTalking] = useState<number | null>(null)
  const today = todayIn()
  const talk = talkText(lang)
  const load = useCallback(() => getJson<Page>(`/web/l/client/${token}`).then(({ status, data }) => {
    if (data) setPage(data)
    setState((was) => data ? 'ok' : status !== 0 ? 'gone' : was === 'ok' ? 'ok' : 'offline')
  }), [token])
  useEffect(() => {
    void load()
    const onVisible = () => { if (document.visibilityState === 'visible') void load() }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [load])

  const orders = page?.orders ?? []
  const ready = orders.filter((o) => o.status === 'DONE' || o.status === 'FITTING_READY')
  const working = orders.filter((o) => o.status === 'ACCEPTED' || o.status === 'IN_WORK').sort(dueFirst)
  // Неоплаченное отданное — первым: из него складывается «К оплате»
  const closed = orders.filter((o) => o.status === 'SHIPPED').sort((a, b) => Number(owes(b)) - Number(owes(a)) || b.statusAt.localeCompare(a.statusAt))
  const paid = (o: Order) => {
    if (o.priceSom == null) return null
    if (o.paid) return <span className="li-sum is-paid num">{somText(o.priceSom)} · {tr('paid')}</span>
    if (o.paidSom > 0) return <span className={owes(o) ? 'li-sum is-owed num' : 'li-sum num'}>{tr('paidPart', { paid: somText(o.paidSom), rest: somText(o.priceSom - o.paidSom) })}</span>
    return <span className="li-sum num">{somText(o.priceSom)}{owes(o) && <b className="is-owed"> · {tr('unpaid')}</b>}</span>
  }
  /** Несколько работ или одна в нескольких штуках — строками, с расчётом: из чего сложилась сумма. */
  const works = (o: Order) => o.works.length === 1 && !hasBreakdown(o.works) ? workLine(o) : (
    <ul className="lab-worklines">
      {o.mark && <li className="hint">{o.mark}</li>}
      {o.works.map((w, i) => <li key={i}><span>{workText(w)}</span>{workSum(w) && <small className="num">{workSum(w)}</small>}</li>)}
    </ul>
  )
  /** Спросить или ответить прямо под своей работой; открыта одна лента. */
  const chat = (o: Order) => {
    const open = talking === o.number
    return (
      <div className="lab-rowtalk">
        <button type="button" className="btn small" aria-expanded={open} aria-label={`${talk(open ? 'hide' : 'open')}: № ${o.number}`} onClick={() => setTalking(open ? null : o.number)}>
          <LabIcon name="chat" size={18} />{talk(open ? 'hide' : 'open')}{!open && <TalkBadge n={o.unread} lang={lang} />}</button>
        {open && <LabTalk io={siteTalk(`/web/l/client/${token}/${o.number}/messages`)} lang={lang} side="clinic" onRead={() => void load()}
          tell={page ? whatsappUrl(page.labPhone, talk('toldLab', { n: o.number })) : undefined} />}
      </div>
    )
  }
  const row = (o: Order) => (
    <LinkRow key={o.number} lang={lang} number={o.number} work={works(o)} stage={o.status} below={chat(o)}>
      {o.status === 'DONE' || o.status === 'SHIPPED' ? <span>{shortDay(lang, dateOf(o.statusAt))}</span> : <DueBadge lang={lang} today={today} dueOn={o.dueOn} dueAt={o.dueAt} />}
      {paid(o)}
    </LinkRow>
  )
  const group = (label: string, list: Order[], fold = false) => <LabGroup lang={lang} label={label} list={list} row={row} fold={fold} />
  return (
    <LabLink lang={lang} onLang={setLang} state={state} gone={tr('pageGone')} onRetry={() => void load()}>
      {page && (
        <LabPage title={tr('pageTitle')} tab={`${tr('pageTitle')} — ${page.labName}`} sub={tr('pageFrom', { lab: labCalled(page.labName), client: quoteClinic(page.clientName) })}
          actions={<>
            <a className="btn" href={whatsappUrl(page.labPhone, tr('msgClient', { client: quoteClinic(page.clientName) }))} target="_blank" rel="noopener noreferrer"><LabIcon name="whatsapp" size={18} />{app('write')}</a>
            <a className="btn" href={`tel:+${page.labPhone}`} title={formatPhone(page.labPhone)}><LabIcon name="phone" size={18} />{tr('pageCall')}</a>
            {page.labPage && <a className="btn" href={labPath(page.labPage)}><LabIcon name="prices" size={18} />{tr('labSite')}</a>}
          </>}>
          {orders.length > 0 && (
            <section className="lab-hero is-client" aria-label={tr('pageDue')}>
              <p className="lab-hero-sum"><span>{tr('pageDue')}</span><strong className="num">{somText(page.dueSom)}</strong></p>
              <p className="lab-hero-chips">{ready.length > 0 && <span>{app('readyN', { n: ready.length })}</span>}{working.length > 0 && <span>{app('openN', { n: working.length })}</span>}{page.dueSom === 0 && <span>{app('noDebt')}</span>}</p>
            </section>
          )}
          <div className="lab-cols">
            <div className="lab-col">
              {orders.length === 0 && <LabEmpty icon="orders" title={tr('pageEmpty')} />}
              {group(tr('pageReady'), ready)}
              {group(tr('working'), working)}
              {group(tr('closed'), closed, true)}
            </div>
            <div className="lab-col">
              <LabCard title={tr('promoTitle')} className="lab-promo">
                <p>{tr('promo', { lab: labCalled(page.labName) })}</p>
                <a className="btn primary" href={signupLink('lab')} onClick={() => keepLabInvite({ token })}>{tr('promoJoin')}</a>
                <a className="btn" href="/#/lab" onClick={() => keepLabInvite({ token })}>{tr('promoHave')}</a>
              </LabCard>
              <p className="hint small">{tr('pageKeep')}</p>
            </div>
          </div>
        </LabPage>
      )}
    </LabLink>
  )
}
