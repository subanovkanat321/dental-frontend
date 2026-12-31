import { minutesOf, somText } from '../../lib/time'
import { useMedia } from '../../lib/useMedia'
import { useLab } from './labContext'
import { debtorsOf } from './labOwnTexts'
import { dayTitle, greeting, weekday } from './labAppTexts'
import { making, toTell, weekLoad, whenOf, type Work } from './labData'
import { LabDebtors } from './LabDebtors'
import { LabAskBanner } from './LabAskButton'
import { LabCommunityCard } from './LabCommunity'
import { LabTipCard } from './LabHelp'
import { LabIcon, type LabIconName } from './LabIcon'
import { LabShift } from './LabShift'
import { ordersHref, techHref } from './labRoute'
import { stageText } from './labStageTexts'
import { shortClinic, shortNames } from './labName'
import { LabCard, LabFold, LabNote, LabPage, LabTile } from './LabUi'
import { WorkRow } from './LabWorks'
import { useClosed } from './useClosed'

/** Сколько строк списка видно на сводке: остальное — в разделе. На телефоне строка выше втрое — и строк меньше. */
const SHOWN = { phone: 3, wide: 5 }

/**
 * «Сегодня»: первое, что видит лаборатория утром, — сколько сдавать и что горит; ниже — новые наряды, готовое, что пора отдать,
 * кто должен и кто из техников загружен. Одной лентой: важное сверху. Каждое число открывает список, из которого оно посчитано.
 */
export function LabHome() {
  const { lang, tr, data, works, today, lab, can } = useLab()
  const shown = SHOWN[useMedia('(min-width: 760px)') ? 'wide' : 'phone']
  const active = works.filter(making)
  // Уже стоят выше — «Сообщите клинике» и «Сообщения от клиник» — второй раз не повторяем
  const urgent = active.filter((w) => ['late', 'today', 'tomorrow'].includes(whenOf(w.dueOn, today)) && w.stage !== 'NEW' && !toTell(w) && w.unread === 0)
  const fresh = works.filter((w) => w.stage === 'NEW')
  const ready = works.filter((w) => w.stage === 'DONE')
  // Этапы дошли до примерки или кончились, а клиника ещё не знает
  const tell = works.filter(toTell)
  // Клиника спросила — работа может стоять, пока ей не ответят
  const asked = works.filter((w) => w.unread > 0)
  const debtors = debtorsOf(data.own.clients)
  const busyTechs = [...data.techs].sort((a, b) => b.open - a.open)
  const most = Math.max(1, ...busyTechs.map((t) => t.open))
  const { money } = data.own
  const empty = works.length === 0
  // Строк уже на экран — долги, загрузка и сообщество свёрнуты: главное в них видно и в заголовке
  const roomy = [asked, fresh, tell, urgent, ready].reduce((n, items) => n + Math.min(shown, items.length), 0) <= shown
  const names = data.techs.map((t) => t.name)
  const who = (list: typeof busyTechs, n: (t: typeof busyTechs[number]) => string) => list.map((t) => `${shortNames(t.name, names)}${n(t)}`).join(', ')
  const late = busyTechs.filter((t) => t.overdue > 0)
  const free = busyTechs.filter((t) => t.open === 0)
  const list = (items: Work[]) => <ul>{items.slice(0, shown).map((w) => <WorkRow key={w.key} work={w} />)}</ul>
  return (
    <LabPage title={greeting(tr, minutesOf(new Date().toISOString()))} sub={dayTitle(lang, today)} actions={!data.cabinet.technician && <LabShift />}>
      <Steps />
      {empty ? lab && <LabAskBanner /> : <Hero works={active} />}
      {asked.length > 0 && <LabCard title={tr('askedTitle')} count={asked.length} className="is-asked">{list(asked)}</LabCard>}
      {fresh.length > 0 && <LabCard title={tr('freshTitle')} count={fresh.length} className="is-new" more={fresh.length > shown ? { href: ordersHref({ show: 'NEW' }), label: tr('allOrders') } : undefined}>{list(fresh)}</LabCard>}
      {!empty && lab && <LabAskBanner />}
      {!empty && (
        <div className="lab-tilerow">
          <LabTile href={ordersHref({ show: 'making' })} icon="clock" tone="orders" value={active.length} label={tr('tileWorking')} />
          <LabTile href={ordersHref({ show: 'DONE' })} icon="box" tone="money" value={ready.length} label={tr('tileReady')} />
          {can.money && <LabTile href="#/money" icon="money" tone="home" value={somText(money.monthSom)} label={tr('tileGot')} />}
        </div>
      )}
      {tell.length > 0 && <LabCard title={stageText(lang)('ready')} count={tell.length} className="is-ready">{list(tell)}</LabCard>}
      {urgent.length > 0 && <LabCard title={tr('urgent')} count={urgent.length} hint={tr('urgentHint')} more={{ href: '#/orders', label: tr('allOrders') }}>{list(urgent)}</LabCard>}
      {ready.length > 0 && <LabCard title={tr('readyTitle')} count={ready.length} more={ready.length > shown ? { href: ordersHref({ show: 'DONE' }), label: tr('allOrders') } : undefined}>{list(ready)}</LabCard>}
      {!empty && urgent.length + fresh.length + ready.length + tell.length + asked.length === 0 && (
        <LabCard title={tr('tileWorking')} count={active.length} more={{ href: '#/orders', label: tr('allOrders') }}>{active.length > 0 ? list(active) : <p className="hint">{tr('heroCalm')}</p>}</LabCard>
      )}
      {money.dueSom > 0 && (
        <LabFold id="home-debts" title={`${tr('tileOwed')} ${somText(money.dueSom)}`} brief={debtors.map((c) => shortClinic(c.name)).join(', ')} open={roomy}>
          <LabDebtors clients={debtors.slice(0, SHOWN.wide)} />
          <a className="lab-more" href="#/money">{tr('allMoney')}<LabIcon name="next" size={16} /></a>
        </LabFold>
      )}
      {busyTechs.length > 0 && (
        <LabFold id="home-load" title={tr('loadTitle')} open={roomy}
          brief={late.length > 0 ? <span className="error">{tr('lateBy', { who: who(late, (t) => ` ${t.overdue}`) })}</span> : free.length > 0 ? tr('freeNow', { who: who(free, () => '') }) : undefined}>
          <ul className="lab-loads">
            {busyTechs.slice(0, 6).map((t) => (
              <li key={t.id}>
                <a href={techHref(t.id)}>
                  <span>{t.name}</span>{t.overdue > 0 ? <b className="error">{tr('lateOf', { n: t.overdue, all: t.open })}</b> : <span className="hint">{t.open > 0 ? tr('load', { n: t.open }) : tr('free')}</span>}
                  <span className="lab-bar" aria-hidden="true"><i style={{ width: `${(t.open / most) * 100}%` }} /></span>
                </a>
              </li>
            ))}
          </ul>
          <a className="lab-more" href="#/team">{tr('allTeam')}<LabIcon name="next" size={16} /></a>
        </LabFold>
      )}
      <LabCommunityCard open={roomy} />
      <LabTipCard />
      {!lab && data.cabinet.technician && <p className="hint">{tr('ownWorkHint')}</p>}
    </LabPage>
  )
}

/** Сколько сдать сегодня и неделя вперёд: столбик — день, нажали — заказы этого дня. */
function Hero({ works }: { works: Work[] }) {
  const { lang, tr, today } = useLab()
  const n = (when: string) => works.filter((w) => whenOf(w.dueOn, today) === when).length
  const week = weekLoad(works, today)
  const most = Math.max(1, ...week.map((d) => d.n))
  const late = n('late')
  const chips = [n('tomorrow') > 0 && tr('heroTomorrow', { n: n('tomorrow') }), n('week') > 0 && tr('heroWeek', { n: n('week') })].filter(Boolean)
  return (
    <section className="lab-hero" aria-label={tr('heroToday')}>
      <div className="lab-hero-text">
        <a href={ordersHref({ day: today })}><span>{tr('heroToday')}</span><strong className="num">{week[0]!.n}</strong></a>
        <p>
          {late > 0 && <a className="lab-hero-late" href={ordersHref({ show: 'late' })}>{tr('heroLate', { n: late })}</a>}
          {chips.map((c) => <span key={c as string}>{c}</span>)}
          {late === 0 && week[0]!.n === 0 && chips.length === 0 && <span>{tr('heroCalm')}</span>}
        </p>
      </div>
      <div className="lab-hero-week" role="group" aria-label={tr('weekChart')}>
        {week.map((d) => {
          const day = weekday(lang, d.day)
          return (
            <a key={d.day} href={ordersHref({ day: d.day })} aria-label={tr('dayN', { day: dayTitle(lang, d.day), n: d.n })} className={d.day === today ? 'is-today' : day.weekend ? 'is-weekend' : undefined}>
              <b className="num">{d.n || ''}</b><span className="lab-hero-bar"><i style={{ height: d.n ? `${Math.max(12, (d.n / most) * 100)}%` : '3px' }} /></span><small>{day.name}</small><small className="num">{day.day}</small>
            </a>
          )
        })}
      </div>
    </section>
  )
}

/** «С чего начать»: пока не сделаны все шаги. Сделанный шаг остаётся с галочкой — видно, что осталось. */
function Steps() {
  const { tr, data, works, can } = useLab()
  const [closed, close] = useClosed('tish.lab.page-later')
  const all: { done: boolean; hidden?: boolean; href: string; icon: LabIconName; title: string; hint: string }[] = [
    { done: works.length > 0, href: '#/orders/new', icon: 'orders', title: tr('stepOrder'), hint: tr('stepOrderHint') },
    { hidden: !can.money || !can.setup, done: data.own.prices.some((p) => p.priceSom != null), href: '#/prices', icon: 'prices', title: tr('stepPrices'), hint: tr('stepPricesHint') },
    { hidden: !can.setup, done: data.own.page != null, href: '#/page', icon: 'page', title: tr('stepPage'), hint: tr('stepPageHint') },
    { hidden: !can.setup, done: data.techs.length > 0, href: '#/team', icon: 'team', title: tr('stepTeam'), hint: tr('stepTeamHint') },
    { done: data.cabinet.notified, href: '#/settings', icon: 'bell', title: tr('stepNews'), hint: tr('stepNewsHint') },
  ]
  const steps = all.filter((s) => !s.hidden)
  if (steps.every((s) => s.done)) return null
  // Работаете один — техники не нужны: после первых заказов список шагов уходит. Про свою страницу — одной строкой: о ней могли не знать
  if (works.length > 3) {
    return data.own.page || closed || !can.setup ? null : <LabNote icon="page" text={tr('pageNote')} onClose={close}><a className="btn small" href="#/page">{tr('pageNoteGo')}</a></LabNote>
  }
  return (
    <LabCard title={tr('start')} hint={tr('startHint')} className="lab-start">
      <ol>
        {steps.map((s) => (
          <li key={s.href} className={s.done ? 'is-done' : undefined}>
            <a href={s.href}><span className="lab-start-ico"><LabIcon name={s.done ? 'check' : s.icon} /></span><span><strong>{s.title}</strong><small>{s.done ? tr('stepDone') : s.hint}</small></span><LabIcon name="next" size={18} /></a>
          </li>
        ))}
      </ol>
    </LabCard>
  )
}
