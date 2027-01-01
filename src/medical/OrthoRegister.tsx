import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'

import { api, unwrap, type ApiError, type Schemas } from '../api/client'
import { Capsule } from '../layout/Capsule'
import { EmptyState } from '../layout/EmptyState'
import { Loading } from '../layout/Loading'
import { ageYears, yearsText } from '../lib/age'
import { plural } from '../lib/plural'
import { rowOpen } from '../lib/rowClick'
import { briefDate, shortDate } from '../lib/time'
import { dateText, JAWS } from './ortho'
import './orthoRegister.css'

type Registry = Schemas['OrthoRegisterRegistry']
type OrthoRow = Schemas['OrthoRegisterRow']
type Kind = OrthoRow['kind']
type View = 'late' | Kind

const KIND: Record<Kind, string> = { BRACES: 'Брекеты', ALIGNERS: 'Элайнеры', RETENTION: 'Ретенция' }

/** Плитки сверху — они же отбор: сколько и кто. Нажали ещё раз — снова все. */
const VIEWS: { key: View; label: string; has: (r: OrthoRow) => boolean }[] = [
  { key: 'late', label: 'Пора позвать', has: (r) => r.late != null && r.late !== 'LOST' },
  { key: 'BRACES', label: 'Брекеты', has: (r) => r.kind === 'BRACES' },
  { key: 'ALIGNERS', label: 'Элайнеры', has: (r) => r.kind === 'ALIGNERS' },
  { key: 'RETENTION', label: 'Ретенция', has: (r) => r.kind === 'RETENTION' },
]

const MATERIAL: Record<NonNullable<OrthoRow['wires'][number]['material']>, string> = { NITI: 'NiTi', CU_NITI: 'термо NiTi', SS: 'сталь', TMA: 'TMA' }

/** Сколько строк рисуем сразу: дальше — «Показать ещё». */
const PAGE = 60

const days = (n: number) => `${n} ${plural(n, 'день', 'дня', 'дней')}`
/** Недели — как говорят ортодонты: «дуга стоит 7 недель». */
const weeks = (n: number) => { const w = Math.floor(n / 7); return `${w} ${plural(w, 'неделю', 'недели', 'недель')}` }

/**
 * Почему пациент в «Пора позвать» — одной короткой фразой, без рода: «смену капы не отмечает 25 дней». LOST — пропал больше
 * чем на полгода: в «Пора позвать» не входит, строка — в конце списка, спокойным серым.
 */
function lateText(r: OrthoRow): string | null {
  const n = r.lateDays ?? 0
  switch (r.late) {
    case 'TRAY': return `смену капы не отмечает ${days(n)}`
    case 'WIRE': return `дуга стоит ${weeks(n)}`
    case 'VISIT': return `без визита ${weeks(n)}`
    case 'CHECK': return n > 0 ? `контроль ждёт ${days(n)}` : 'пора на контроль'
    case 'LOST': return 'нет визитов больше полугода'
    default: return null
  }
}

/** «5 мес. из 12» — сколько идёт лечение и срок «обычно» из плана. */
function term(r: OrthoRow): string {
  if (r.monthsIn == null) return ''
  return r.plannedMonths ? `${r.monthsIn} мес. из ${r.plannedMonths}` : `${r.monthsIn} мес.`
}

function useOrthoRegistry() {
  return useQuery<Registry, ApiError>({ queryKey: ['ortho', 'registry'], queryFn: () => unwrap(api.GET('/api/ortho/patients')) })
}

/**
 * «Пациенты → Ортодонтия»: все, кто на брекетах, элайнерах и в ретенции, одним списком. У каждого — ход лечения полосой
 * («капа 8 из 24», «выровнено на 40 %»), какие дуги стоят и когда следующий визит. «Пора позвать» — сверху: смену капы не
 * отмечает, шесть недель без визита и записи, подошёл контроль ретенции (правила — на сервере, chart/internal/OrthoRegister).
 * Ищем на экране: имя в адрес запроса не уходит.
 */
export function OrthoRegister({ picked, onOpen }: { picked: number | null; onOpen: (patientId: number) => void }) {
  const registry = useOrthoRegistry()
  const [view, setView] = useState<View | null>(null)
  const [query, setQuery] = useState('')
  const [limit, setLimit] = useState(PAGE)
  if (registry.isPending) return <Loading />
  if (registry.error) return <p className="error" role="alert">{registry.error.message}</p>
  const all = registry.data.patients
  if (!all.length) {
    return (
      <EmptyState fill title="Ортодонтических пациентов пока нет">
        Откройте медкарту пациента → «Брекеты»: запишите дугу или задайте план лечения (брекеты или элайнеры) — пациент появится
        здесь, с ходом лечения и пометкой, когда его пора позвать.
      </EmptyState>
    )
  }
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const shown = VIEWS.find((v) => v.key === view)
  const rows = all.filter((r) => (!shown || shown.has(r)) && words.every((w) => r.patientName.toLowerCase().includes(w)))
  return (
    <div className="ortho-register">
      <div className="ortho-views" role="group" aria-label="Кого показать">
        {VIEWS.map((v) => {
          const n = all.filter(v.has).length
          return (
            <button key={v.key} type="button" data-view={v.key} data-empty={n === 0 || undefined} aria-pressed={view === v.key}
              onClick={() => { setView(view === v.key ? null : v.key); setLimit(PAGE) }}>
              <b className="num">{n}</b><span>{v.label}</span>
            </button>
          )
        })}
      </div>
      <section className="card-block wide ortho-list-block" aria-label="Ортодонтические пациенты">
        <div className="ortho-tools">
          <input type="search" className="search" aria-label="Поиск пациента" placeholder="Имя пациента" value={query}
            onChange={(e) => { setQuery(e.target.value); setLimit(PAGE) }} />
          <span className="hint">{shown ? `${shown.label}: ${rows.length}` : `Всего: ${rows.length}`}</span>
        </div>
        {rows.length === 0 ? (
          <p className="hint ortho-none">{words.length ? 'Никого не нашли. Попробуйте часть фамилии.' : view === 'late' ? 'Сейчас звать некого: все записаны или были недавно.' : 'Таких пациентов нет.'}</p>
        ) : (
          <ul className="ortho-list" aria-label={`${shown?.label ?? 'Все пациенты'}: ${rows.length}`}>
            {rows.slice(0, limit).map((r) => <Row key={r.patientId} row={r} active={picked === r.patientId} onOpen={() => onOpen(r.patientId)} />)}
          </ul>
        )}
        {rows.length > limit && <button type="button" className="btn ortho-rest" onClick={() => setLimit(limit + PAGE)}>Показать ещё {Math.min(PAGE, rows.length - limit)}</button>}
      </section>
    </div>
  )
}

function Row({ row: r, active, onOpen }: { row: OrthoRow; active: boolean; onOpen: () => void }) {
  const age = ageYears(r.birthDate)
  const late = lateText(r)
  return (
    <li {...rowOpen(onOpen, 'ortho-row', active && 'active')} data-kind={r.kind}>
      <span className="ortho-row-who">
        <button type="button" className="row-link" onClick={onOpen}>{r.patientName}</button>
        <span className="hint">{[KIND[r.kind], age != null && age < 120 ? yearsText(age) : '', r.kind === 'RETENTION' ? '' : term(r)].filter(Boolean).join(' · ')}</span>
      </span>
      <span className="ortho-row-progress"><Progress row={r} /></span>
      <span className="ortho-row-what"><Standing row={r} /></span>
      <span className="ortho-row-next">
        {late && <span className="ortho-late" data-lost={r.late === 'LOST' || undefined}>{late}</span>}
        <span className="hint">{r.nextVisitAt ? `записан ${shortDate(r.nextVisitAt, true)}` : 'не записан'}</span>
      </span>
    </li>
  )
}

/** Ход лечения: капы — «капа 8 из 24»; брекеты — отметка врача «выровнено на 40 %», нет её — сколько прошло из срока. */
function Progress({ row: r }: { row: OrthoRow }) {
  if (r.kind === 'ALIGNERS' && r.trays) {
    const now = r.tray ?? 0
    const text = now > 0 ? `капа ${now} из ${r.trays}` : `кап в плане: ${r.trays}`
    return (
      <>
        <span className="ortho-bar">
          <Capsule size="sm" percent={(now / r.trays) * 100} now={now} max={r.trays} label={`Элайнеры: ${text}`}
            tone={now >= r.trays ? 'done' : r.late === 'TRAY' || r.late === 'LOST' ? 'behind' : 'accent'} />
          <b className="num">{text}</b>
        </span>
        <span className="hint">{r.trayChangedOn ? `смена капы отмечена ${briefDate(r.trayChangedOn)}` : 'смену кап пациент не отмечает'}</span>
      </>
    )
  }
  if (r.kind === 'RETENTION') {
    return (
      <>
        <b>{r.removedOn ? `Брекеты сняты ${dateText(r.removedOn)}` : 'Брекеты сняты'}</b>
        {r.checkOn && <span className="hint">контроль {dateText(r.checkOn)}</span>}
      </>
    )
  }
  if (r.percent != null) {
    return (
      <>
        <span className="ortho-bar">
          <Capsule size="sm" percent={r.percent} tone={r.percent >= 100 ? 'done' : 'accent'} label={`Выровнено на ${r.percent}%`} />
          <b className="num">выровнено на {r.percent}%</b>
        </span>
        {r.checkedOn && <span className="hint">осмотр {briefDate(r.checkedOn)}</span>}
      </>
    )
  }
  if (r.monthsIn != null && r.plannedMonths) {
    return (
      <span className="ortho-bar">
        <Capsule size="sm" percent={(r.monthsIn / r.plannedMonths) * 100} now={Math.min(r.monthsIn, r.plannedMonths)} max={r.plannedMonths}
          tone={r.monthsIn > r.plannedMonths ? 'behind' : 'accent'} label={`Срок лечения: ${term(r)}`} />
        <b className="num">{term(r)}</b>
      </span>
    )
  }
  return <span className="hint">план лечения не задан</span>
}

/** Что стоит сейчас: «Верх 16 NiTi · Низ 19×25 NiTi» и с какого дня самая новая дуга. */
function Standing({ row: r }: { row: OrthoRow }) {
  if (!r.wires.length) {
    return r.kind === 'BRACES' ? <span className="hint">дуги в журнале не записаны</span> : null
  }
  const newest = r.wires.map((w) => w.placedOn).sort().at(-1)!
  return (
    <>
      <span>{r.wires.map((w) => [JAWS[w.jaw], w.label, w.material ? MATERIAL[w.material] : ''].filter(Boolean).join(' ')).join(' · ')}</span>
      <span className="hint">дуга с {briefDate(newest)}</span>
    </>
  )
}
