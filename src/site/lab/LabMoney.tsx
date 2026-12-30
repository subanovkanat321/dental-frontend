import { useEffect, useState } from 'react'

import type { Schemas } from '../../api/client'
import { dateOf, somNumber, somText } from '../../lib/time'
import { linkDayText } from '../linkPage'
import { getJson } from '../web'
import type { AppKey } from './labAppTexts'
import { useLab } from './labContext'
import { LabDebtors } from './LabDebtors'
import { LabExpenses } from './LabExpenses'
import { LabIcon } from './LabIcon'
import { moneyText } from './labMoneyTexts'
import { debtorsOf } from './labOwnTexts'
import { reportText } from './labReportTexts'
import { ownClinicHref } from './labRoute'
import { monthText } from './labTeamTexts'
import { LabCard, LabPage, LabSwitch, LabTile } from './LabUi'

type Money = Schemas['LabClientViewsMoneyPage']
type Month = Schemas['LabClientViewsMoneyMonth']
type Measure = 'got' | 'done' | 'paidOut'

const som: Record<Measure, (m: Month) => number> = { got: (m) => m.gotSom, done: (m) => m.doneSom, paidOut: (m) => m.techsSom }
const HINT: Record<Measure, AppKey> = { got: 'gotHint', done: 'doneHint', paidOut: 'paidOutHint' }

const leftOf = (m: Month) => m.gotSom - m.techsSom - m.spentSom

/** Сколько оплат видно сразу: за год их набегает больше сотни. */
const SHOWN = 8

/** «Деньги»: кто должен, что получено и сдано по месяцам, сколько выплатить техникам и история оплат. */
export function LabMoney() {
  const { lang, tr, data } = useLab()
  const [all, setAll] = useState(false)
  const [page, setPage] = useState<Money | null>(null)
  const [error, setError] = useState(false)
  // Приняли оплату или отдали работу — цифры пересчитываются вместе с остальным кабинетом
  useEffect(() => {
    void getJson<Money>('/web/l/money').then((r) => {
      setError(!r.data)
      if (r.data) setPage(r.data)
    })
  }, [data])
  const { money, clients } = data.own
  const debtors = debtorsOf(clients)
  const techs = data.techs.reduce((sum, t) => sum + t.dueSom, 0)
  const now = page?.months.at(-1)
  return (
    <LabPage title={tr('money')} actions={<><a className="btn" href="#/reports"><LabIcon name="trend" size={18} />{reportText(lang)('title')}</a></>}>
      <div className="lab-tilerow">
        <LabTile icon="receipt" tone="team" value={somText(money.dueSom)} label={tr('tileOwed')} />
        <LabTile icon="money" tone="money" value={somText(money.monthSom)} label={tr('tileGot')} />
        <LabTile href="#/orders?show=making" icon="clock" tone="orders" value={somText(money.workingSom)} label={tr('workingSom')} />
        {data.techs.length > 0 && <LabTile href="#/team" icon="team" tone="clinics" value={somText(techs)} label={tr('techsOwed')} />}
      </div>
      {error && !page && <p className="error" role="alert">{tr('noData')}</p>}
      <div className="lab-cols is-money">
        <div className="lab-col">
          {page && <Months months={page.months} />}
          {now != null && now.tishSom > 0 && <p className="hint small">{tr('tishMoney', { som: somText(now.tishSom) })}</p>}
          <LabCard title={tr('history')} className="is-history">
            {!page?.receipts.length ? <p className="hint">{page ? tr('noHistory') : tr('loading')}</p> : (
              <>
                <ul className="lab-lines">
                  {(all ? page.receipts : page.receipts.slice(0, SHOWN)).map((r) => (
                    <li key={`${r.paidAt}-${r.clientId ?? r.clientName}`}>
                      {r.clientId == null ? <span className="lab-line"><Receipt receipt={r} /></span> : <a href={ownClinicHref(r.clientId)}><Receipt receipt={r} /></a>}
                    </li>
                  ))}
                </ul>
                {!all && page.receipts.length > SHOWN && <button type="button" className="btn lab-start-btn" onClick={() => setAll(true)}>{tr('moreN', { n: page.receipts.length - SHOWN })}</button>}
              </>
            )}
          </LabCard>
        </div>
        <div className="lab-col">
          <LabCard title={moneyText(lang)('remindTitle')} count={debtors.length || undefined}>
            {debtors.length === 0 ? <p className="hint">{tr('noDebts')}</p> : <LabDebtors clients={debtors} />}
          </LabCard>
          {page && <LabExpenses expenses={page.expenses} />}
        </div>
      </div>
    </LabPage>
  )
}

function Receipt({ receipt: r }: { receipt: Schemas['LabClientViewsReceipt'] }) {
  const { lang, tr } = useLab()
  return <><span>{r.clientName}<small className="hint">{linkDayText(lang, dateOf(r.paidAt))} · {tr('forOrders', { list: r.orders.join(', ') })}</small></span><strong className="num">+{somText(r.som)}</strong></>
}

/** Двенадцать месяцев столбиками: одна величина за раз — деньги разного смысла на одном графике не сравнить. Все числа — таблицей. */
function Months({ months }: { months: Month[] }) {
  const { lang, tr } = useLab()
  const t = moneyText(lang)
  const [measure, setMeasure] = useState<Measure>('got')
  const [picked, setPicked] = useState(months.length - 1)
  const [table, setTable] = useState(false)
  const value = som[measure]
  const most = Math.max(...months.map(value))
  const month = months[picked] ?? months.at(-1)!
  const words = (m: Month) => `${monthText(lang, m.month)}: ${somText(value(m))}`
  if (months.every((m) => m.doneSom + m.gotSom + m.techsSom + m.spentSom === 0)) return <LabCard title={tr('byMonth')}><p className="hint">{tr('noMonths')}</p></LabCard>
  return (
    <LabCard title={tr('byMonth')}>
      <LabSwitch label={tr('measure')} value={measure} onChange={setMeasure} options={(['got', 'done', 'paidOut'] as const).map((m) => ({ value: m, label: tr(m) }))} />
      <p className="lab-monthline" aria-live="polite"><strong className="num">{somText(value(month))}</strong><span className="hint">{monthText(lang, month.month)} · {tr(HINT[measure])}</span></p>
      {!table && (
        <div className="lab-months is-money" role="group" aria-label={tr('byMonth')}>
          {months.map((m, i) => (
            <button key={m.month} type="button" aria-pressed={i === picked} aria-label={words(m)} title={words(m)} onClick={() => setPicked(i)} onMouseEnter={() => setPicked(i)}>
              <span className="lab-month-track"><span className="lab-month-fill" style={{ height: most > 0 ? `${(value(m) / most) * 100}%` : 0 }} /></span>
              <span className="lab-month-name">{monthText(lang, m.month).slice(0, 3).toLowerCase()}</span>
            </button>
          ))}
        </div>
      )}
      {table && (
        <div className="lab-tablewrap">
          <table className="lab-table is-stack">
            <thead><tr><th scope="col">{tr('month')}</th><th scope="col">{tr('works')}</th><th scope="col">{tr('done')}</th><th scope="col">{tr('got')}</th><th scope="col">{tr('paidOut')}</th><th scope="col">{t('spent')}</th><th scope="col">{t('leftShort')}</th></tr></thead>
            <tbody>{[...months].reverse().map((m) => {
              const cells: [string, number][] = [[tr('works'), m.works], [tr('done'), m.doneSom], [tr('got'), m.gotSom], [tr('paidOut'), m.techsSom], [t('spent'), m.spentSom]]
              return (
                <tr key={m.month}>
                  <th scope="row">{monthText(lang, m.month)} {m.month.slice(0, 4)}</th>
                  {cells.map(([label, n]) => <td key={label} data-label={label} className={n === 0 ? 'is-none' : undefined}>{somNumber(n)}</td>)}
                  <td data-label={t('leftShort')} className="is-main">{somNumber(leftOf(m)).replace('-', '−')}</td>
                </tr>
              )
            })}</tbody>
          </table>
        </div>
      )}
      {!table && (
        <dl className="lab-facts is-left">
          <div><dt>{tr('got')}</dt><dd className="num">{somText(month.gotSom)}</dd></div>
          <div><dt>{tr('paidOut')}</dt><dd className="num">−{somText(month.techsSom)}</dd></div>
          <div><dt>{t('spent')}</dt><dd className="num">−{somText(month.spentSom)}</dd></div>
          <div className="is-total"><dt>{t('monthLeft')}<small className="hint">{t('monthLeftHint')}</small></dt><dd className="num">{somText(leftOf(month)).replace('-', '−')}</dd></div>
        </dl>
      )}
      <button type="button" className="btn small lab-start-btn" aria-pressed={table} onClick={() => setTable(!table)}><LabIcon name="list" size={16} />{tr(table ? 'asChart' : 'asTable')}</button>
    </LabCard>
  )
}
