import { useEffect, useState } from 'react'

import type { Schemas } from '../../api/client'
import { Select } from '../../layout/Select'
import { somNumber, somText } from '../../lib/time'
import { linkDayText } from '../linkPage'
import { getJson } from '../web'
import { useLab } from './labContext'
import { LabIcon, type LabIconName } from './LabIcon'
import { monthBefore, moved, PRESETS, preset, reportText, type Period, type Report, type ReportKey } from './labReportTexts'
import { Change, ReportTable } from './LabReportTable'
import { monthText } from './labTeamTexts'
import { ownOrderHref, tishOrderHref } from './labRoute'
import { LabReworkReport } from './LabReworkReport'
import { LabPage, LabTile } from './LabUi'

/** Сколько месяцев назад можно выбрать. */
const BACK = 36

type Total = Report['total']
type Clinic = Report['clinics'][number]
type Row = Report['works'][number]
type Tech = Report['techs'][number]
const leftOf = (t: Total) => t.gotSom - t.techsSom - t.spentSom
type Tile = { key: ReportKey; icon: LabIconName; tone: string; value: (t: Total) => number; calm?: boolean }
const TILES: Tile[] = [
  { key: 'done', icon: 'trend', tone: 'clinics', value: (t) => t.doneSom },
  { key: 'got', icon: 'money', tone: 'money', value: (t) => t.gotSom },
  // Траты: «больше» — не хорошо и не плохо, поэтому без разницы в процентах
  { key: 'techs', icon: 'team', tone: 'team', value: (t) => t.techsSom, calm: true },
  { key: 'spent', icon: 'receipt', tone: 'prices', value: (t) => t.spentSom, calm: true },
  { key: 'left', icon: 'wallet', tone: 'home', value: leftOf, calm: true },
]

/** «Отчёты»: за месяц, квартал или год — сколько сдали и получили, какие клиники и работы, кто сколько сделал; то же самое — книгой Excel. */
export function LabReports() {
  const { lang, tr, today, data } = useLab()
  const due = data.own.money.dueSom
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
              const show = (v: number) => somText(v).replace('-', '−')
              const is = x.value(report.total), was = x.value(report.before)
              const label = t(x.key, { n: report.total.works })
              return <LabTile key={x.key} icon={x.icon} tone={x.tone} value={<>{show(is)}{!x.calm && <Change now={is} before={was} />}</>} label={was ? `${label} · ${t('was', { v: show(was) })}` : label} />
            })}
            {/* Долг — на сегодня, от периода не зависит */}
            <LabTile href="#/clinics" icon="bell" tone={due > 0 ? 'owed' : 'home'} value={somText(due)} label={t('due')} />
          </div>
          {report.clinics.length + report.works.length + report.techs.length === 0 ? <p className="lab-card hint">{t('empty')}</p> : <p className="hint small lab-noprint"><span className="lab-wideonly">{t('hint')}</span><span className="lab-phoneonly">{t('hintPhone')}</span></p>}
          <ReportTable<Clinic, Schemas['LabReportViewsClinicDetail']> title={t('byClinic')} rows={report.clinics} rowKey={(c) => `${c.tish ? 't' : 'o'}${c.id}`}
            name={{ head: t('clinic'), text: (c) => c.name, badge: (c) => c.tish && <> <span className="lab-tish">Tish</span></> }}
            columns={[
              { head: t('doneSom'), value: (c) => c.doneSom, show: (c) => somNumber(c.doneSom), bar: (c) => ({ now: c.doneSom, before: c.beforeSom }) },
              { head: t('profit'), value: (c) => c.profitSom ?? null, show: (c) => c.profitSom == null ? '—' : somNumber(c.profitSom).replace('-', '−') },
              { head: t('gotSom'), value: (c) => c.tish ? null : c.gotSom, show: (c) => c.tish ? '—' : somNumber(c.gotSom) },
              { head: t('count'), value: (c) => c.works },
              { head: t('reworks'), value: (c) => c.reworks, show: (c) => c.reworks || '—' },
            ]}
            detail={{ path: (c) => `/web/l/report/clinics/${c.id}?tish=${c.tish}&${query}`, render: (d) => <ClinicDetail d={d} /> }} />
          <ReportTable<Row, never> title={t('byWork')} rows={report.works} rowKey={(w) => `${w.sale}${w.name}`}
            name={{ head: t('work'), text: (w) => w.sale ? `${w.name} · ${t('sale')}` : w.name }}
            columns={[
              { head: t('som'), value: (w) => w.som || null, show: (w) => w.som ? somNumber(w.som) : '—', bar: (w) => ({ now: w.som, before: w.beforeSom }) },
              { head: t('units'), value: (w) => w.units },
            ]} />
          <ReportTable<Tech, Schemas['LabReportViewsTechDetail']> title={t('byTech')} rows={report.techs} rowKey={(x) => String(x.id)}
            name={{ head: t('tech'), text: (x) => x.name }}
            columns={[
              { head: t('earned'), value: (x) => x.som, show: (x) => somNumber(x.som), bar: (x) => ({ now: x.som, before: x.beforeSom }) },
              { head: t('tasks'), value: (x) => x.tasks }, { head: t('techUnits'), value: (x) => x.units },
              { head: t('inTime'), value: (x) => x.inTime }, { head: t('days'), value: (x) => x.days, show: (x) => x.days || '—' },
            ]}
            detail={{ path: (x) => `/web/l/report/techs/${x.id}?${query}`, render: (d) => <TechDetail d={d} /> }} />
          <LabReworkReport summary={report.reworks} />
          {report.clinics.length > 0 && <p className="hint small">{t('profitNote')}</p>}
          <p className="hint small">{t('note')}</p>
        </div>
      )}
    </LabPage>
  )
}

function ClinicDetail({ d }: { d: Schemas['LabReportViewsClinicDetail'] }) {
  const { lang } = useLab()
  const t = reportText(lang)
  if (d.orders.length === 0) return <p className="hint small">{t('nothing')}</p>
  return (
    <div className="lab-report-more">
      <section><h3>{t('whatWorks')}</h3><ul>{d.works.map((w) => <li key={`${w.sale}${w.name}`}><span>{w.name} × {w.units}</span><b>{w.som ? somNumber(w.som) : '—'}</b></li>)}</ul></section>
      <section><h3>{t('whichOrders')}</h3><ul>{d.orders.map((o) => (
        <li key={`${o.id ?? 't'}-${o.number}`}><a href={o.id != null ? ownOrderHref(o.id) : tishOrderHref(o.labId!, o.number)}>№ {o.number}</a><span>{linkDayText(lang, o.on)} · {o.text}</span><b>{o.som == null ? '—' : somNumber(o.som)}</b></li>
      ))}</ul></section>
    </div>
  )
}

function TechDetail({ d }: { d: Schemas['LabReportViewsTechDetail'] }) {
  const { lang } = useLab()
  const t = reportText(lang)
  if (d.works.length === 0) return <p className="hint small">{t('nothing')}</p>
  return <div className="lab-report-more"><section><h3>{t('operations')}</h3><ul>{d.works.map((w) => <li key={w.name}><span>{w.name} × {w.units}</span><b>{somNumber(w.som)}</b></li>)}</ul></section></div>
}
