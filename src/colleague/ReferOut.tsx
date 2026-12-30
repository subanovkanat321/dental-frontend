import { useQuery } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'

import { useAnamnesis } from '../api/anamnesis'
import { api, fetchBlob, unwrap, type Schemas } from '../api/client'
import { Loading } from '../layout/Loading'
import { Sheet } from '../layout/Sheet'
import { shortDate } from '../lib/time'
import { Thumb } from '../medical/Thumb'
import { docDate } from '../print/paper'
import { PrintSheet } from '../print/PrintSheet'
import { SheetSend } from '../print/SheetSend'
import { canInsertNote, insertNote } from '../schedule/noteInsert'
import { ENDO_CHECK, verdict, type Answers, type Level } from './endoCheck'
import { ASKS, draftOf, noteFor, recordLine, TO, type To } from './letter'
import './referOut.css'

type FileView = Schemas['PatientFilesView']
type Letter = { to: To; tooth: string; diagnosis: string; done: string; ask: string; why: string; files: FileView[] }
type Props = {
  patient: { id: number; fullName?: string | null; birthDate?: string | null }
  /** Врач приёма — подпись на листе */
  doctorName?: string
  appointmentId?: number
  /** Зубы из услуг приёма */
  teeth: number[]
  onClose: () => void
}

/** Больше на лист не помещается; остальные коллега попросит. */
const MAX_IMAGES = 4

/**
 * «Направить к коллеге» (2026-12-30, владелец: «да добавь»): зуб, диагноз, что сделано — из заметки, снимки — из карты. Врач проверяет, и
 * выходит лист с шапкой клиники: печать или картинкой в мессенджер. Коллеге сам Tish ничего не отправляет.
 */
export default function ReferOut(props: Props) {
  const { id } = props.patient
  const path = { params: { path: { patientId: id } } }
  const notes = useQuery({ queryKey: ['notes', id], queryFn: () => unwrap(api.GET('/api/patients/{patientId}/notes', path)), retry: false })
  const files = useQuery({ queryKey: ['files', id], queryFn: () => unwrap(api.GET('/api/patients/{patientId}/files', path)), retry: false })
  if (notes.isPending || files.isPending) {
    return <Sheet label="Направить к коллеге" title="Направить к коллеге" onClose={props.onClose} wide><Loading variant="inline" /></Sheet>
  }
  const images = (files.data ?? []).filter((f) => f.kind === 'XRAY' && f.contentType !== 'application/pdf')
  return <ReferForm {...props} draft={draftOf(noteFor(notes.data ?? [], props.appointmentId), props.teeth)} images={images} />
}

function ReferForm({ patient, doctorName, appointmentId, draft, images, onClose }: Props & { draft: ReturnType<typeof draftOf>; images: FileView[] }) {
  const [to, setTo] = useState<To>('Эндодонтист')
  const [tooth, setTooth] = useState(draft.tooth)
  const [diagnosis, setDiagnosis] = useState(draft.diagnosis)
  const [done, setDone] = useState(draft.done)
  const [ask, setAsk] = useState('')
  const [why, setWhy] = useState('')
  const [picked, setPicked] = useState<number[]>(images.slice(0, 1).map((f) => f.id!))
  const [paper, setPaper] = useState<Letter | null>(null)
  const toggle = (id: number) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length < MAX_IMAGES ? [...p, id] : p))
  const show = () => setPaper({ to, tooth: tooth.trim(), diagnosis: diagnosis.trim(), done: done.trim(), ask: ask.trim(), why: why.trim(), files: images.filter((f) => picked.includes(f.id!)) })
  return (
    <>
      <Sheet label="Направить к коллеге" title="Направить к коллеге" onClose={onClose} wide>
        <form className="form refer-out" onSubmit={(e) => { e.preventDefault(); show() }}>
          <div className="chips-pick" role="group" aria-label="К кому">
            {TO.map((x) => <button key={x} type="button" className="chip" aria-pressed={to === x} onClick={() => setTo(x)}>{x}</button>)}
          </div>
          {to === 'Эндодонтист' && <EndoCheck onReasons={setWhy} />}
          <label className="field"><span>Зуб</span>
            <input value={tooth} maxLength={60} placeholder="например, 36" onChange={(e) => setTooth(e.target.value)} /></label>
          <div className="field"><span id="refer-ask">О чём просите</span>
            <div className="chips-pick" role="group" aria-label="Частые просьбы">
              {ASKS[to].map((x) => <button key={x} type="button" className="chip" aria-pressed={ask === x} onClick={() => setAsk(ask === x ? '' : x)}>{x}</button>)}
            </div>
            <input aria-labelledby="refer-ask" value={ask} maxLength={200} placeholder="или своими словами" onChange={(e) => setAsk(e.target.value)} /></div>
          <label className="field"><span>Диагноз</span>
            <textarea rows={2} maxLength={600} value={diagnosis} onChange={(e) => setDiagnosis(e.target.value)} /></label>
          <label className="field"><span>Что уже сделано</span>
            <textarea rows={2} maxLength={1200} value={done} placeholder="и что пошло не так, если было" onChange={(e) => setDone(e.target.value)} /></label>
          <label className="field"><span>Почему направляете</span>
            <textarea rows={2} maxLength={800} value={why} onChange={(e) => setWhy(e.target.value)} /></label>
          {images.length > 0 && (
            <div className="field"><span>Снимки на лист · {picked.length}</span>
              <div className="refer-images" role="group" aria-label="Снимки на лист">
                {images.slice(0, 12).map((f) => (
                  <button key={f.id} type="button" aria-pressed={picked.includes(f.id!)} disabled={!picked.includes(f.id!) && picked.length >= MAX_IMAGES}
                    aria-label={`Снимок: ${fileText(f)}`} onClick={() => toggle(f.id!)}>
                    <Thumb path={`/api/patients/${patient.id}/files/${f.id}?thumb=true`} alt="" /><span>{fileText(f)}</span>
                  </button>
                ))}
              </div></div>
          )}
          <div className="confirm-actions">
            <button type="button" className="btn" onClick={onClose}>Отмена</button>
            <button type="submit" className="btn primary" disabled={!ask.trim()}>Готово — открыть лист</button>
          </div>
          {!ask.trim() && <p className="hint small">Напишите, о чём просите коллегу</p>}
        </form>
      </Sheet>
      {paper && <ReferPaper letter={paper} patient={patient} doctorName={doctorName} appointmentId={appointmentId} onClose={() => setPaper(null)} />}
    </>
  )
}

const fileText = (f: FileView) => [f.caption || 'рентген', f.takenOn ? shortDate(`${f.takenOn}T12:00:00Z`) : ''].filter(Boolean).join(', ')

/** Проверка сложности: свёрнута, пока не нужна; отмеченное становится причиной направления. */
function EndoCheck({ onReasons }: { onReasons: (text: string) => void }) {
  const [open, setOpen] = useState(false)
  const [answers, setAnswers] = useState<Answers>({})
  const result = verdict(answers)
  const pick = (id: string, level: Level) => {
    const next = { ...answers, [id]: answers[id] === level ? undefined : level }
    setAnswers(next)
    onReasons(verdict(next).reasons.join('; '))
  }
  return (
    <section className="refer-check" aria-label="Лечить самому или направить">
      <button type="button" className="link" aria-expanded={open} onClick={() => setOpen(!open)}>Лечить самому или направить? Проверка за минуту {open ? '▴' : '▾'}</button>
      {open && (
        <>
          {ENDO_CHECK.map((r) => (
            <div key={r.id} className="refer-row" role="group" aria-label={r.title}>
              <b>{r.title}</b>
              {(['prepare', 'refer'] as const).map((l) => r[l] && (
                <button key={l} type="button" className="chip" data-level={l} aria-pressed={answers[r.id] === l} onClick={() => pick(r.id, l)}>{r[l]}</button>
              ))}
            </div>
          ))}
          <p className="refer-verdict" data-level={result.level} role="status"><b>{result.title}</b></p>
          <p className="hint small">Отёк быстро растёт, температура, трудно глотать или дышать — не направление, а срочно в стационар. Проверка — подсказка, решаете вы.</p>
        </>
      )}
    </section>
  )
}

function ReferPaper({ letter: l, patient, doctorName, appointmentId, onClose }: { letter: Letter; patient: Props['patient']; doctorName?: string; appointmentId?: number; onClose: () => void }) {
  const sheet = useRef<HTMLElement>(null)
  const [sending, setSending] = useState(false)
  const [noted, setNoted] = useState(false)
  const anamnesis = useAnamnesis(patient.id)
  const alerts = (anamnesis.data?.items ?? []).filter((i) => i.alert && (i.yes || i.text)).map((i) => `${i.label || (i.title ?? '').replace(/\?$/, '')}${i.text ? `: ${i.text}` : ''}`)
  return (
    <PrintSheet title="Направление" onClose={onClose} sheetRef={sheet}
      tools={
        <>
          <button type="button" className="btn" onClick={() => setSending(true)}>📷 Отправить картинкой</button>
          {canInsertNote(appointmentId) && (
            <button type="button" className="btn" disabled={noted} onClick={() => setNoted(insertNote(appointmentId!, recordLine(l.to, l.tooth, l.ask)))}>
              {noted ? '✓ В заметке приёма — сохраните её' : 'Добавить в заметку'}</button>
          )}
          {sending && <SheetSend label="Направление" image={{ fileName: 'napravlenie.png' }} sheet={() => sheet.current} telegram={false} onClose={() => setSending(false)} />}
        </>
      }>
      {() => (
        <>
          <h1>Направление</h1>
          <dl>
            <dt>К кому</dt><dd>{l.to}</dd>
            <dt>Пациент</dt><dd>{patient.fullName}</dd>
            {patient.birthDate && <><dt>Дата рождения</dt><dd>{patient.birthDate.split('-').reverse().join('.')}</dd></>}
            {l.tooth && <><dt>Зуб</dt><dd>{l.tooth}</dd></>}
            <dt>Просим</dt><dd><b>{l.ask}</b></dd>
            {l.diagnosis && <><dt>Диагноз</dt><dd>{l.diagnosis}</dd></>}
            {l.done && <><dt>Что сделано</dt><dd className="refer-lines">{l.done}</dd></>}
            {l.why && <><dt>Причина</dt><dd>{l.why}</dd></>}
            {/* Анкета не открылась — так и пишем: пустая строка читалась бы как «аллергий нет» */}
            <dt>Аллергии и важное</dt><dd>{anamnesis.isSuccess ? (alerts.length ? alerts.join('; ') : 'в анкете не отмечено') : 'анкету посмотреть не удалось — уточните у пациента'}</dd>
          </dl>
          {l.files.length > 0 && (
            <div className="refer-paper-images">
              {l.files.map((f) => <figure key={f.id}><FullImage path={`/api/patients/${patient.id}/files/${f.id}`} alt={fileText(f)} /><figcaption>{fileText(f)}</figcaption></figure>)}
            </div>
          )}
          <div className="doc-signs"><span>Врач ______________ {doctorName ?? '________________________'}</span><span>{docDate(new Date().toISOString())}</span></div>
        </>
      )}
    </PrintSheet>
  )
}

/** Снимок целиком: на листе по нему смотрят канал, миниатюры мало. data: — чтобы попал и в «Отправить картинкой». */
function FullImage({ path, alt }: { path: string; alt: string }) {
  const [src, setSrc] = useState<string | null>()
  useEffect(() => {
    let alive = true
    fetchBlob(path).then(dataUrl).then((url) => { if (alive) setSrc(url) }).catch(() => { if (alive) setSrc(null) })
    return () => { alive = false }
  }, [path])
  return src ? <img src={src} alt={alt} onError={() => setSrc(null)} /> : <span className="hint small">{src === null ? 'Снимок не загрузился' : 'Загружаем снимок…'}</span>
}

async function dataUrl(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer())
  let binary = ''
  // Кусками: у fromCharCode есть предел числа аргументов, а снимок — это миллионы байт
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return `data:${blob.type || 'image/jpeg'};base64,${btoa(binary)}`
}
