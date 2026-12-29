import { useState } from 'react'

import { EmptyState } from '../layout/EmptyState'
import { Fold } from '../layout/Fold'
import { Loading } from '../layout/Loading'
import { Select } from '../layout/Select'
import { plural } from '../lib/plural'
import { rowOpen } from '../lib/rowClick'
import { shortDate } from '../lib/time'
import { useImplantRegistry, type ImplantStage, type RegistryRow } from './api'
import { Healing, ImplantState } from './ImplantCard'
import { ImplantArt } from './ImplantArt'
import { sizeText, systemText } from './text'
import './implants.css'

/** Что открыто справа: пациент и, если пришли из строки, его имплант. */
export type ImplantPick = { patientId: number; id?: number }

type View = 'due' | 'healing' | 'crowned' | 'all'

/** Плитки сверху — они же отбор: рисунок этапа, сколько и что это. */
const VIEWS: { key: View; label: string; stage: ImplantStage; has: (r: RegistryRow) => boolean }[] = [
  { key: 'due', label: 'Пора ставить коронку', stage: 'OPENED', has: (r) => r.implant.crownDue },
  { key: 'healing', label: 'Приживаются', stage: 'PLACED', has: (r) => !r.implant.crownDue && (r.implant.stage === 'PLACED' || r.implant.stage === 'OPENED') },
  { key: 'crowned', label: 'С коронкой', stage: 'CROWNED', has: (r) => r.implant.stage === 'CROWNED' },
  { key: 'all', label: 'Все записи', stage: 'CROWNED', has: () => true },
]

/** Сколько строк рисуем сразу: в реестре их тысячи, а смотрят первые. */
const PAGE = 60

/**
 * «Пациенты → Импланты»: кому пора ставить коронку, что приживается, какая система и партия у кого стоит. Поиск — по пациенту,
 * партии, системе и зубу: производитель отозвал партию — видно всех, у кого она стоит. Ищем на экране: имя и номер партии в адрес
 * запроса не уходят.
 */
export function ImplantRegister({ picked, onPick }: { picked: ImplantPick | null; onPick: (pick: ImplantPick) => void }) {
  const registry = useImplantRegistry()
  const [chosen, setChosen] = useState<View | null>(null)
  const [query, setQuery] = useState('')
  const [system, setSystem] = useState('')
  const [limit, setLimit] = useState(PAGE)
  if (registry.isPending) return <Loading />
  if (registry.error) return <p className="error" role="alert">{registry.error.message}</p>
  const { implants, unrecorded } = registry.data
  if (!implants.length && !unrecorded.length) {
    return (
      <EmptyState fill title="Имплантов в учёте пока нет">
        Отметьте имплант на карте зубов пациента — Tish предложит записать систему, размер и партию. В срок напомнит вам и пациенту, что пора ставить коронку.
      </EmptyState>
    )
  }
  const count = (v: View) => implants.filter(VIEWS.find((x) => x.key === v)!.has).length
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const matches = (r: RegistryRow) => {
    const i = r.implant
    const text = [r.patientName, i.tooth, i.system, i.article, i.lot, i.platform, i.doctorName, sizeText(i.diameterMm, i.lengthMm)].join(' ').toLowerCase()
    return words.every((w) => text.includes(w)) && (!system || i.system.toLowerCase() === system)
  }
  // Ищут по всем записям: партию отзывают и у тех, кто давно с коронкой
  const searching = words.length > 0 || system !== ''
  const view: View = chosen ?? (searching ? 'all' : count('due') ? 'due' : count('healing') ? 'healing' : 'all')
  const rows = implants.filter(VIEWS.find((v) => v.key === view)!.has).filter(matches)
  const systems = bySystem(implants)
  return (
    <div className="implant-register">
      <div className="implant-views" role="group" aria-label="Какие импланты показать">
        {VIEWS.map((v) => (
          <button key={v.key} type="button" data-view={v.key} aria-pressed={view === v.key} onClick={() => { setChosen(v.key); setLimit(PAGE) }}>
            <ImplantArt tooth={v.key === 'crowned' ? 46 : 36} stage={v.stage} />
            <span><b className="num">{count(v.key)}</b><span>{v.label}</span></span>
          </button>
        ))}
      </div>
      <section className="card-block wide implant-list-block" aria-label="Импланты пациентов">
        <div className="implant-tools">
          <input type="search" className="search" aria-label="Поиск импланта" placeholder="Пациент, партия, система или зуб" value={query}
            onChange={(e) => { setQuery(e.target.value); setLimit(PAGE) }} />
          {systems.length > 1 && (
            <Select aria-label="Система" value={system} onChange={(e) => { setSystem(e.target.value); setLimit(PAGE) }}>
              <option value="">Все системы</option>
              {systems.map((s) => <option key={s.key} value={s.key}>{s.name}</option>)}
            </Select>
          )}
        </div>
        {rows.length === 0 ? (
          <p className="hint implant-none">{searching ? 'Ничего не нашли. Попробуйте часть номера партии или фамилию.' : view === 'due' ? 'Сейчас некого звать: ни один срок не подошёл.' : 'Здесь пока пусто.'}</p>
        ) : (
          <ul className="implant-list" aria-label={`${VIEWS.find((v) => v.key === view)!.label}: ${rows.length}`}>
            {rows.slice(0, limit).map((r) => <Row key={r.implant.id} row={r} active={picked?.id === r.implant.id} onOpen={() => onPick({ patientId: r.patientId, id: r.implant.id })} />)}
          </ul>
        )}
        {rows.length > limit && <button type="button" className="btn implant-rest" onClick={() => setLimit(limit + PAGE)}>Показать ещё {Math.min(PAGE, rows.length - limit)}</button>}
      </section>
      {(unrecorded.length > 0 || systems.length > 0) && (
        <section className="card-block wide implant-folds" aria-label="Сводка по имплантам">
          {unrecorded.length > 0 && (
            <Fold title="Отмечены на карте зубов, но не записаны" meta={unrecorded.reduce((n, u) => n + u.teeth.length, 0)}>
              <ul className="implant-unrecorded">
                {unrecorded.map((u) => (
                  <li key={u.patientId}>
                    <span><b>{u.patientName}</b> <span className="hint">— {plural(u.teeth.length, 'зуб', 'зубы', 'зубы')} {u.teeth.join(', ')}</span></span>
                    <button type="button" className="btn small" onClick={() => onPick({ patientId: u.patientId })}>Записать</button>
                  </li>
                ))}
              </ul>
            </Fold>
          )}
          {systems.length > 0 && (
            <Fold title="По системам: сколько поставили и сняли" meta={systems.length}>
              <table className="table implant-systems" aria-label="По системам">
                <thead><tr><th>Система</th><th className="r">Поставили</th><th className="r">С коронкой</th><th className="r">Сняли</th></tr></thead>
                <tbody>
                  {systems.map((s) => (
                    <tr key={s.key}>
                      <td>{s.name}</td>
                      <td className="r num" data-label="Поставили">{s.placed}</td>
                      <td className="r num" data-label="С коронкой">{s.crowned}</td>
                      <td className="r num" data-label="Сняли">{s.removed || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Fold>
          )}
        </section>
      )}
    </div>
  )
}

function Row({ row: { patientName, nextVisitAt, implant: i }, active, onOpen }: { row: RegistryRow; active: boolean; onOpen: () => void }) {
  return (
    <li {...rowOpen(onOpen, 'implant-row', active && 'active')}>
      <ImplantArt tooth={i.tooth} stage={i.stage} diameterMm={i.diameterMm} lengthMm={i.lengthMm} />
      <span className="implant-row-who">
        <button type="button" className="row-link" onClick={onOpen}>{patientName}</button>
        <span className="hint">зуб <b className="num">{i.tooth}</b></span>
      </span>
      <span className="implant-row-what">
        <span>{systemText(i)}</span>
        <span className="hint">{[sizeText(i.diameterMm, i.lengthMm), i.lot && `партия ${i.lot}`].filter(Boolean).join(' · ') || 'размер и партия не записаны'}</span>
      </span>
      <span className="implant-row-state"><ImplantState implant={i} /><Healing implant={i} /></span>
      <span className="implant-row-next hint">{nextVisitAt ? `записан ${shortDate(nextVisitAt, true)}` : i.crownDue ? 'не записан' : ''}</span>
    </li>
  )
}

type SystemStat = { key: string; name: string; placed: number; crowned: number; removed: number }

/** По каждой системе — сколько поставили здесь и что с ними стало; чаще всего — первой. Поставленные не у нас не считаем. */
function bySystem(rows: RegistryRow[]): SystemStat[] {
  const stats = new Map<string, SystemStat>()
  for (const { implant: i } of rows) {
    if (!i.system || i.elsewhere) continue
    const key = i.system.toLowerCase()
    const s = stats.get(key) ?? { key, name: i.system, placed: 0, crowned: 0, removed: 0 }
    s.placed++
    if (i.stage === 'CROWNED') s.crowned++
    if (i.stage === 'REMOVED') s.removed++
    stats.set(key, s)
  }
  return [...stats.values()].sort((a, b) => b.placed - a.placed || a.name.localeCompare(b.name, 'ru'))
}
