import { useEffect, useRef, useState } from 'react'

import { ask } from '../lib/confirm'
import { revealOnMount } from '../lib/reveal'
import type { MenuItem } from '../patients/CalmList'
import { useImplantActions, usePatientImplants, type Implant, type ImplantStage } from './api'
import { ImplantCard } from './ImplantCard'
import { ImplantForm, type FormStart } from './ImplantForm'
import { ImplantPassport, type PassportPatient } from './ImplantPassport'
import { StageSheet } from './StageSheet'
import './implants.css'

type Later = Exclude<ImplantStage, 'PLACED'>
type Open = { what: 'form'; start: FormStart } | { what: 'edit'; implant: Implant } | { what: 'stage'; implant: Implant; stage: Later } | { what: 'passport'; implants: Implant[] }

/**
 * «Импланты» пациента: что стоит, на каком этапе и что дальше. В медкарте блок появляется, когда есть что показать или что
 * записать (зуб отмечен имплантом, а системы и партии нет). Нет доступа к медкарте (403) — блока нет.
 *
 * @param marked зубы, отмеченные имплантом на карте рядом: отметили — строка «запишите размер» появляется сразу; нет — как ответил сервер
 * @param focus имплант, который открыли из реестра, — первым и с рамкой
 * @param start приём, на котором поставили: день и врач подставятся
 */
export function PatientImplants({ patient, marked, focus, start }: {
  patient: PassportPatient & { id: number }
  marked?: number[]
  focus?: number
  start?: Omit<FormStart, 'teeth'>
}) {
  const data = usePatientImplants(patient.id)
  const { remove, undo } = useImplantActions(patient.id)
  const [open, setOpen] = useState<Open | null>(null)
  // Что было отмечено, когда открыли карту: о новых отметках строка «запишите размер» подъедет сама
  const [markedBefore] = useState(marked)
  if (data.error?.status === 403 || data.isPending) return null
  if (data.error) return <section className="card-block" aria-label="Импланты"><p className="error" role="alert">{data.error.message}</p></section>
  const { implants } = data.data
  const unrecorded = marked ? marked.filter((t) => !implants.some((i) => i.tooth === t && i.stage !== 'REMOVED')) : data.data.unrecorded
  if (!implants.length && !unrecorded.length) return null
  // Стоящие — первыми, снятые — в конце; открытый из реестра — самым первым
  const shown = [...implants].sort((a, b) => Number(b.id === focus) - Number(a.id === focus) || Number(a.stage === 'REMOVED') - Number(b.stage === 'REMOVED'))
  const own = implants.filter((i) => i.stage !== 'REMOVED' && !i.elsewhere)
  const close = () => setOpen(null)
  const stage = (implant: Implant, to: Later) => () => setOpen({ what: 'stage', implant, stage: to })

  const menu = (i: Implant): MenuItem[] => [
    { label: 'Изменить запись', onSelect: () => setOpen({ what: 'edit', implant: i }) },
    ...(i.stage !== 'REMOVED' && !i.elsewhere ? [{ label: 'Паспорт импланта', hint: 'распечатать или отправить', onSelect: () => setOpen({ what: 'passport', implants: [i] }) }] : []),
    ...(i.stage === 'PLACED' && i.crownDue ? [{ label: 'Раскрыли имплант', onSelect: stage(i, 'OPENED') }] : []),
    ...(i.stage === 'PLACED' && !i.crownDue ? [{ label: 'Поставили коронку', onSelect: stage(i, 'CROWNED') }] : []),
    ...(i.stage === 'OPENED' ? [{ label: 'Отменить «Раскрыли»', onSelect: () => undo.mutate({ id: i.id, stage: 'OPENED' }) }] : []),
    ...(i.stage === 'CROWNED' ? [{ label: 'Отменить «Поставили коронку»', onSelect: () => undo.mutate({ id: i.id, stage: 'CROWNED' }) }] : []),
    ...(i.stage === 'REMOVED' ? [{ label: 'Отменить «Снят»', hint: 'имплант вернётся и на карту зубов', onSelect: () => undo.mutate({ id: i.id, stage: 'REMOVED' }) }] : []),
    ...(i.stage !== 'REMOVED' ? [{ label: 'Имплант снят…', tone: 'bad' as const, onSelect: stage(i, 'REMOVED') }] : []),
    ...(i.canDelete ? [{ label: 'Удалить запись', tone: 'bad' as const, hint: 'внесли по ошибке', onSelect: () => void del(i) }] : []),
  ]
  const del = async (i: Implant) => {
    if (await ask(`Удалить запись об импланте ${i.tooth}? Отметка на карте зубов останется.`, { ok: 'Удалить', danger: true })) remove.mutate(i.id)
  }
  /** Следующий шаг — кнопкой: приживается — «Раскрыли», срок подошёл или раскрыт — «Поставили коронку». */
  const next = (i: Implant) => {
    if (i.stage === 'OPENED' || (i.stage === 'PLACED' && i.crownDue)) return <button type="button" className="btn" onClick={stage(i, 'CROWNED')}>Поставили коронку</button>
    if (i.stage === 'PLACED' && !i.elsewhere) return <button type="button" className="btn" onClick={stage(i, 'OPENED')}>Раскрыли имплант</button>
    return undefined
  }
  const error = remove.error ?? undo.error
  return (
    <section className="card-block wide patient-implants" aria-label="Импланты">
      <div className="patient-implants-head">
        <h2>Импланты</h2>
        {own.length > 1 && <button type="button" className="btn" aria-label="Паспорт имплантов" onClick={() => setOpen({ what: 'passport', implants: own })}>Паспорт</button>}
        <button type="button" className="btn" onClick={() => setOpen({ what: 'form', start: { ...start } })}>＋ Имплант</button>
      </div>
      {unrecorded.length > 0 && <AskToRecord teeth={unrecorded} known={markedBefore ?? unrecorded} onRecord={() => setOpen({ what: 'form', start: { ...start, teeth: unrecorded } })} />}
      {shown.length > 0 && <ul className="implant-cards">{shown.map((i) => <ImplantCard key={i.id} implant={i} menu={menu(i)} action={next(i)} active={i.id === focus} />)}</ul>}
      {error && <p className="error" role="alert">{error.message}</p>}
      {open?.what === 'form' && <ImplantForm patientId={patient.id} data={data.data} start={open.start} onClose={close} />}
      {open?.what === 'edit' && <ImplantForm patientId={patient.id} data={data.data} edit={open.implant} onClose={close} />}
      {open?.what === 'stage' && <StageSheet patientId={patient.id} implant={open.implant} stage={open.stage} onClose={close} />}
      {open?.what === 'passport' && <ImplantPassport patient={patient} implants={open.implants} onClose={close} />}
    </section>
  )
}

/**
 * «Имплант 36: система, размер и партия не записаны». Имплант отметили на карте только что — показываем строку: она под
 * картой, на телефоне за краем экрана.
 */
function AskToRecord({ teeth, known, onRecord }: { teeth: number[]; known: number[]; onRecord: () => void }) {
  const box = useRef<HTMLDivElement>(null)
  const seen = useRef(known)
  useEffect(() => {
    const fresh = teeth.filter((t) => !seen.current.includes(t))
    seen.current = [...seen.current, ...fresh]
    if (fresh.length) revealOnMount(box.current)
  }, [teeth])
  return (
    <div className="implant-ask" ref={box}>
      <p><b>{teeth.length > 1 ? `Импланты ${teeth.join(', ')}` : `Имплант ${teeth[0]}`}:</b> на карте зубов отмечено, а система, размер и партия не записаны.</p>
      <button type="button" className="btn primary" onClick={onRecord}>Записать размер и партию</button>
    </div>
  )
}
