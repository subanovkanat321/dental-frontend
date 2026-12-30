import { useEffect, useState, type ReactNode } from 'react'

import { Select } from '../../layout/Select'
import { somNumber, somText } from '../../lib/time'
import { getJson } from '../web'
import { useLab } from './labContext'
import { LabIcon, type LabIconName } from './LabIcon'
import { monthBefore, moved, PRESETS, preset, reportText, type Period, type Report, type ReportKey } from './labReportTexts'
import { monthText } from './labTeamTexts'
import { LabCard, LabPage, LabTile } from './LabUi'

const ROWS = 10
/** Сколько месяцев назад можно выбрать. */
const BACK = 36

type Total = Report['total']
const leftOf = (t: Total) => t.gotSom - t.techsSom - t.spentSom
const TILES: { key: ReportKey; icon: LabIconName; tone: string; value: (t: Total) => number; plain?: boolean }[] = [
  { key: 'works', icon: 'orders', tone: 'orders', value: (t) => t.works, plain: true },
  { key: 'done', icon: 'trend', tone: 'clinics', value: (t) => t.doneSom },
  { key: 'got', icon: 'money', tone: 'money', value: (t) => t.gotSom },
  { key: 'techs', icon: 'team', tone: 'team', value: (t) => t.techsSom },
  { key: 'spent', icon: 'receipt', tone: 'prices', value: (t) => t.spentSom },
  { key: 'left', icon: 'wallet', tone: 'home', value: leftOf },
]

/** «Отчёты»: за месяц, квартал или год — сколько сдали и получили, какие клиники и работы, кто сколько сделал; то же самое — книгой Excel. */
export function LabReports() {
  const { lang, tr, today } = useLab()
  const t = reportText(lang)
  const now = today.slice(0, 7)
  const [period, setPeriod] = useState<Period>(() => preset('month', now))
  const [answer, setAnswer] = useState<{ key: string; report: Report | null } | null>(null)
  const query = `from=${period.from}&to=${period.to}`
  useEffect(() => {
    let live = true
    void getJson<Report>(`/web/l/report?${query}`).then((r) => { if (live) setAnswer({ key: query, report: r.data }) })
    return () => { live = false }
  }, [query])
  const loading = answer?.key !== query
  const report = answer?.report
  const months = Array.from({ length: BACK }, (_, i) => monthBefore(now, i))
  const month = (name: 'from' | 'to') => (
    <div className="field"><span>{t(name)}</span>
      <Select aria-label={t(name)} locale={lang} value={period[name]} onChange={(e) => setPeriod(moved(period, { [name]: e.target.value }))}>
        {months.map((m) => <option key={m} value={m}>{`${monthText(lang, m)} ${m.slice(0, 4)}`}</option>)}
      </Select>
    </div>
  )
  const same = (p: Period) => p.from === period.from && p.to === period.to
  return (
    <LabPage title={t('title')} back={{ href: '#/money', label: tr('money') }}
      actions={<a className="btn primary" href={`/web/l/report.xlsx?${query}&lang=${lang}`} download><LabIcon name="doc" size={18} />{t('excel')}</a>}>
      <div className="lab-card lab-period">
        <div className="lab-flags" role="group" aria-label={t('period')}>
          {PRESETS.map((p) => <button key={p} type="button" className="btn small lab-chip" aria-pressed={same(preset(p, now))} onClick={() => setPeriod(preset(p, now))}>{t(p)}</button>)}
        </div>
        <div className="lab-stock-pair lab-report-months">{month('from')}{month('to')}</div>
      </div>
      {!report ? <p className={loading ? 'hint' : 'error'} role={loading ? undefined : 'alert'}>{tr(loading ? 'loading' : 'noData')}</p> : (
        <div className="lab-report" aria-busy={loading}>
          <div className="lab-tilerow">
            {TILES.map((x) => {
              const show = (v: number) => x.plain ? String(v) : somText(v).replace('-', '−')
              const was = x.value(report.before)
              return <LabTile key={x.key} icon={x.icon} tone={x.tone} value={show(x.value(report.total))} label={was ? `${t(x.key)} · ${t('was', { v: show(was) })}` : t(x.key)} />
            })}
          </div>
          {report.clinics.length + report.works.length + report.techs.length === 0 && <p className="lab-card hint">{t('empty')}</p>}
          <Table title={t('byClinic')} head={[t('clinic'), t('count'), t('reworks'), t('doneSom'), t('gotSom')]}
            rows={report.clinics.map((c) => [<>{c.name}{c.tish && <> <span className="lab-tish">Tish</span></>}</>, c.works, c.reworks || '—', somNumber(c.doneSom), c.tish ? '—' : somNumber(c.gotSom)])} />
          <Table title={t('byWork')} head={[t('work'), t('units'), t('som')]} rows={report.works.map((w) => [w.sale ? `${w.name} · ${t('sale')}` : w.name, w.units, w.som ? somNumber(w.som) : '—'])} />
          <Table title={t('byTech')} head={[t('tech'), t('tasks'), t('techUnits'), t('earned'), t('inTime'), t('days')]} rows={report.techs.map((x) => [x.name, x.tasks, x.units, somNumber(x.som), x.inTime, x.days || '—'])} />
          <p className="hint small">{t('note')}</p>
        </div>
      )}
    </LabPage>
  )
}

function Table({ title, head, rows }: { title: string; head: string[]; rows: ReactNode[][] }) {
  const { lang } = useLab()
  const [all, setAll] = useState(false)
  if (rows.length === 0) return null
  return (
    <LabCard title={title} count={rows.length}>
      <div className="lab-tablewrap" tabIndex={0} role="region" aria-label={`${title}: ${head.join(', ')}`}>
        <table className="lab-table is-report">
          <thead><tr>{head.map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
          <tbody>{(all ? rows : rows.slice(0, ROWS)).map((r, i) => <tr key={i}>{r.map((c, j) => j === 0 ? <th key={j} scope="row">{c}</th> : <td key={j}>{c}</td>)}</tr>)}</tbody>
        </table>
      </div>
      {!all && rows.length > ROWS && <button type="button" className="lab-more" onClick={() => setAll(true)}>{reportText(lang)('more', { n: rows.length })}</button>}
    </LabCard>
  )
}
