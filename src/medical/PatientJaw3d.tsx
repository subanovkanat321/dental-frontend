import { useMemo, useState } from 'react'

import type { Schemas } from '../api/client'
import { Jaw3dDialog } from '../jaw3d/Jaw3dDialog'
import { JAW_LOOK_TEXT, JAW_PAINT, jawSlots } from '../jaw3d/model'
import { shortDate } from '../lib/time'
import type { Task } from '../tasks/api'
import { toothName } from './bigToothText'
import { canalsText } from './canals'
import { PerioSheet, PerioSummary } from './Perio'
import { deepest, usePerio } from './perioApi'
import { PLAN_WORK_RU, toothWork } from './planKinds'
import type { Step } from './planMarks'
import type { Dentition } from './dentition'
import { hasCanals, stateText } from './toothStates'
import { watchReason } from './toothWatchModel'

type Tooth = Schemas['ToothView']

/**
 * «3D» у карты зубов врача (2026-12-17, шаг 2 «3D как у Diagnocat»): вся челюсть, зубы цветом по карте пациента и
 * «под наблюдением». Нажал зуб — что на нём, кто и когда отметил, заметка; «Открыть на карте» закрывает 3D и открывает
 * карточку этого зуба (правка — там). Данные — те же, что у карты (`/teeth`, задачи), новых запросов нет.
 */
export function PatientJaw3d({ patientId, readOnly = false, teeth, dentition, watches, plan, onTooth, onClose }: {
  patientId: number
  /** Только просмотр (чужая карта, ассистент): внести осмотр нельзя */
  readOnly?: boolean
  teeth: readonly Tooth[]
  /** План лечения пациента: зубы с несделанной работой помечены «В плане» (зуб на карте при этом может быть здоров). */
  plan?: readonly Step[]
  dentition: Dentition
  watches: ReadonlyMap<number, Task>
  /** Открыть карточку зуба на карте (окно 3D закрывается). */
  onTooth: (n: number) => void
  onClose: () => void
}) {
  const byNumber = new Map(teeth.map((t) => [t.number, t]))
  const perio = usePerio(patientId)
  const [perioOf, setPerioOf] = useState<number | null>(null)
  const perioByTooth = useMemo(() => new Map((perio.data?.teeth ?? []).map((x) => [x.number, x])), [perio.data])
  const depth = useMemo(() => new Map([...perioByTooth].map(([n, x]) => [n, deepest(x)])), [perioByTooth])
  const work = useMemo(() => toothWork(plan), [plan])
  const planned = useMemo(() => new Set([...work].filter(([, w]) => w.plan.length > 0).map(([n]) => n)), [work])
  const slots = useMemo(() => jawSlots(teeth, dentition, new Set(watches.keys()), planned, depth), [teeth, dentition, watches, planned, depth])
  const list = teeth.filter((t) => t.state !== 'HEALTHY' || (t.endo && t.endo !== 'NONE')).sort((a, b) => a.number - b.number)
  const plannedOnly = [...planned].filter((n) => !list.some((t) => t.number === n)).sort((a, b) => a - b)
  const planText = (n: number) => (work.get(n)?.plan ?? []).map((k) => PLAN_WORK_RU[k]).join(', ')
  return (
    <>
    <Jaw3dDialog title="Зубы в 3D" sub="Цветом по карте пациента · модель общая, не снимок" slots={slots} onClose={onClose}
      list={list.length || plannedOnly.length ? (
        <ul className="jaw3d-list">
          {list.map((t) => <li key={t.number}><b>{t.number}</b> — {stateText(t.number, t.state ?? 'HEALTHY', t.surfaces, t.endo)}</li>)}
          {plannedOnly.map((n) => <li key={`p${n}`}><b>{n}</b> — в плане: {planText(n)}</li>)}
        </ul>
      ) : <p className="hint">На карте всё здорово — отметок нет.</p>}
      info={(_slot, s) => {
        if (s.number == null) return <p className="hint">На этом месте в молочном прикусе зуба нет.</p>
        const n = s.number
        const t = byNumber.get(n)
        const state = t?.state ?? 'HEALTHY'
        const canals = hasCanals(state) ? canalsText(t?.canals) : ''
        const watch = watches.get(n)
        const why = watch ? watchReason(watch) : ''
        return (
          <section className="card-block jaw3d-card" aria-label={`Зуб ${n}`}>
            <div className="jaw3d-card-head">
              <i style={{ background: JAW_PAINT[s.look].color }} aria-hidden="true" />
              <h3>Зуб {n} · {toothName(n)}</h3>
            </div>
            <p>{stateText(n, state, t?.surfaces, t?.endo)}</p>
            {canals && <p className="hint small">Каналы: {canals}</p>}
            {planned.has(n) && <p>🗂 В плане: {planText(n)}</p>}
            {watch && <p>🔍 {JAW_LOOK_TEXT.ru.watch}{why ? ` — ${why}` : ''}{watch.dueAt ? `, пересмотреть ${shortDate(watch.dueAt)}` : ''}</p>}
            {t?.note && <p className="hint">Заметка: {t.note}</p>}
            {perioByTooth.get(n) && <PerioSummary tooth={perioByTooth.get(n)!} />}
            {t?.updatedAt && <p className="hint small">Отметил{t.doctorName ? ` ${t.doctorName},` : ''} {shortDate(t.updatedAt)}</p>}
            <div className="form-actions">
              <button type="button" className="btn" onClick={() => onTooth(n)}>Открыть на карте</button>
              {!readOnly && n < 49 && <button type="button" className="btn" onClick={() => setPerioOf(n)}>{perioByTooth.has(n) ? 'Пародонт: изменить' : 'Пародонт: внести'}</button>}
            </div>
          </section>
        )
      }} />
    {perioOf != null && <PerioSheet patientId={patientId} number={perioOf} current={perioByTooth.get(perioOf)} onClose={() => setPerioOf(null)} />}
    </>
  )
}
