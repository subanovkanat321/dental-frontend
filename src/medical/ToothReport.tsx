import { useMutation, useQuery } from '@tanstack/react-query'
import { useState } from 'react'

import { api, ApiError, fetchBlob, unwrap, type Schemas } from '../api/client'
import { JAW_LOOK_TEXT, JAW_PAINT, type JawLook } from '../jaw3d/model'
import { Sheet } from '../layout/Sheet'
import { shortDate } from '../lib/time'
import { canShareFile, save } from '../print/sheetFiles'
import { SendSheet } from './FileSend'
import { Thumb } from './Thumb'
import '../print/planSend.css'
import './toothReport.css'

type FileView = Schemas['PatientFilesView']
type Look = Schemas['ToothReportsTooth']['look']
type Lang = Schemas['ToothReportsOptions']['lang']

const FILE_NAME = 'otchet-o-zubah.pdf'

/** Столько снимков берёт сервер (ToothReports.MAX_FRAMES). */
export const MAX_FRAMES = 12

/** Вид зуба сервера → вид 3D-карты: те же цвета, что у «3D» (src/jaw3d/model.ts). */
const LOOK: Record<Look, JawLook> = {
  CARIES: 'caries', TREATING: 'treating', WATCH: 'watch', TREATED: 'treated', CROWN: 'crown', IMPLANT: 'implant',
  HEALTHY: 'healthy', MISSING: 'missing',
}

/**
 * «📄 Отчёт о зубах» (2026-12-17, шаг 4 «3D как у Diagnocat») — кнопка под картой зубов. PDF для пациента собирает сервер
 * (ToothReports): обложка с логотипом клиники, формула зубов цветом как в «3D» с легендой «проблемные / лечёные / здоровые / нет»,
 * по каждому отмеченному зубу — что сейчас и что делали, отмеченные здесь снимки, по галочке — план лечения, подпись врача.
 * Язык — пациента (ru / ky). «Собрать PDF» → «Поделиться» или «Скачать»; «Отправить пациенту» — PDF ложится в медкарту файлом
 * «Отчёт о зубах» и уходит, как любой PDF медкарты (бот, ссылка на 30 дней, QR). Картинки 3D в PDF нет: 3D рисует браузер,
 * а PDF — сервер; вместо неё формула цветом.
 *
 * @param phone телефон пациента или представителя для WhatsApp
 */
export function ToothReport({ patientId, phone, onClose }: { patientId: number; phone?: string | null; onClose: () => void }) {
  const options = useQuery({
    queryKey: ['tooth-report', patientId],
    queryFn: () => unwrap(api.GET('/api/patients/{patientId}/tooth-report', { params: { path: { patientId } } })),
    retry: false,
  })
  const [picked, setPicked] = useState<number[]>([])
  const [chosenLang, setLang] = useState<Lang | null>(null)
  const [noPlan, setNoPlan] = useState(false)
  const data = options.data
  const lang = chosenLang ?? data?.lang ?? 'ru'
  const withPlan = Boolean(data?.plan) && !noPlan
  const body = { fileIds: picked, plan: withPlan, lang }
  const [ready, setReady] = useState<{ file: File; url: string } | null>(null)
  const drop = () => {
    if (ready) URL.revokeObjectURL(ready.url)
    setReady(null)
  }
  const build = useMutation<Blob, ApiError>({
    mutationFn: () => fetchBlob(`/api/patients/${patientId}/tooth-report/pdf`, body),
    onSuccess: (blob) => {
      if (ready) URL.revokeObjectURL(ready.url)
      setReady({ file: new File([blob], FILE_NAME, { type: 'application/pdf' }), url: URL.createObjectURL(blob) })
    },
  })
  const [saved, setSaved] = useState<FileView | null>(null)
  const [sent, setSent] = useState('')
  const keep = useMutation<FileView, ApiError>({
    mutationFn: () => unwrap(api.POST('/api/patients/{patientId}/tooth-report/save', { params: { path: { patientId } }, body })),
    onSuccess: setSaved,
  })
  const close = () => {
    if (ready) URL.revokeObjectURL(ready.url)
    onClose()
  }
  if (saved) {
    return <SendSheet patientId={patientId} file={saved} phone={phone} onClose={close} onSent={setSent} />
  }
  const toggle = (id: number) => {
    drop()
    setPicked((p) => p.includes(id) ? p.filter((x) => x !== id) : p.length >= MAX_FRAMES ? p : [...p, id])
  }
  const busy = build.isPending || keep.isPending
  const teeth = data?.teeth ?? []
  const frames = data?.frames ?? []
  return (
    <Sheet label="Отчёт о зубах" title="📄 Отчёт о зубах" onClose={close}>
      <div className="plan-send tooth-report">
        {options.isPending && <p className="hint">Смотрим карту и снимки…</p>}
        {options.error && <p className="error" role="alert">{options.error.message}</p>}
        {data && (
          <>
            <div className="plan-send-part">
              <span className="plan-send-label" id="tooth-report-teeth">Зубы в отчёте · {teeth.length}</span>
              {teeth.length ? (
                <ul className="tooth-report-teeth" aria-labelledby="tooth-report-teeth">
                  {teeth.map((t) => (
                    <li key={t.number} title={JAW_LOOK_TEXT.ru[LOOK[t.look]]}>
                      <i style={{ background: JAW_PAINT[LOOK[t.look]].color }} aria-hidden="true" />
                      <b>{t.number}</b> <span className="hint small">{JAW_LOOK_TEXT.ru[LOOK[t.look]]}</span>
                    </li>
                  ))}
                </ul>
              ) : <p className="hint">По карте все зубы здоровы — в отчёте будет формула и снимки.</p>}
              <p className="hint small">Формула зубов цветом, как в «3D». По каждому зубу — что сейчас и что делали; заметки врача пациенту не попадут.</p>
            </div>

            <div className="plan-send-part">
              <span className="plan-send-label" id="tooth-report-frames">Снимки · {picked.length} из {Math.min(frames.length, MAX_FRAMES)}</span>
              {frames.length ? (
                <div role="group" aria-labelledby="tooth-report-frames" className="tooth-report-frames">
                  {frames.map((f) => {
                    const on = picked.includes(f.id)
                    const full = !on && picked.length >= MAX_FRAMES
                    return (
                      <label key={f.id} className={`tooth-report-frame${on ? ' on' : ''}${full ? ' muted' : ''}`}>
                        <input type="checkbox" checked={on} disabled={busy || full} onChange={() => toggle(f.id)}
                          aria-label={`Снимок ${shortDate(f.day)}${f.caption ? ` — ${f.caption}` : ''}`} />
                        <span className="thumb"><Thumb path={`/api/patients/${patientId}/files/${f.id}?thumb=true`} alt="" /></span>
                        <span className="small">{shortDate(f.day)}{f.caption ? ` · ${f.caption}` : ''}</span>
                        {f.teeth.length > 0 && <span className="hint small">под зубом {f.teeth.join(', ')}</span>}
                      </label>
                    )
                  })}
                </div>
              ) : <p className="hint">Снимков и фото в медкарте нет — загрузите во вкладке «Снимки и фото».</p>}
              <p className="hint small">Снимок с номером зуба в подписи встанет под этим зубом, остальные — в конце, «Снимки». До {MAX_FRAMES} снимков.</p>
            </div>

            <div className="plan-send-part">
              <span className="plan-send-label">Язык отчёта</span>
              <div className="segments" role="group" aria-label="Язык отчёта">
                {([['ru', 'Русский'], ['ky', 'Кыргызча']] as const).map(([key, title]) => (
                  <button key={key} type="button" aria-pressed={lang === key} disabled={busy} onClick={() => { drop(); setLang(key) }}>{title}</button>
                ))}
              </div>
              {data.plan ? (
                <label className="check">
                  <input type="checkbox" checked={withPlan} disabled={busy} onChange={() => { drop(); setNoPlan(!noPlan) }} />
                  {' '}Приложить план лечения <span className="hint small">— тот же лист, что «📄 PDF» плана, по-русски</span>
                </label>
              ) : <p className="hint small">План лечения пуст — в отчёт не войдёт.</p>}
            </div>

            <p className="hint small">Картинки 3D-модели в PDF нет — вместо неё формула зубов цветом. Внизу — подпись врача.</p>
            <div className="actions plan-send-go">
              {ready ? (
                <>
                  {canShareFile(ready.file) && (
                    <button type="button" className="btn primary"
                      onClick={() => void navigator.share({ files: [ready.file], title: 'Отчёт о зубах' }).catch(() => undefined)}>📄 Поделиться PDF</button>
                  )}
                  <button type="button" className={canShareFile(ready.file) ? 'btn' : 'btn primary'} onClick={() => save(ready.url, FILE_NAME)}>⬇ Скачать PDF</button>
                </>
              ) : (
                <button type="button" className="btn primary" disabled={busy} onClick={() => build.mutate()}>
                  {build.isPending ? 'Собираем PDF…' : 'Собрать PDF'}
                </button>
              )}
              <button type="button" className="btn" disabled={busy} onClick={() => keep.mutate()}>
                {keep.isPending ? 'Сохраняем…' : '📤 Отправить пациенту'}
              </button>
            </div>
            <p className="hint small">«Отправить пациенту» сохранит PDF в медкарту («Снимки и фото») и отправит в бот, ссылкой в WhatsApp (30 дней) или QR — на странице по ссылке нет имени.</p>
          </>
        )}
        {sent && <p className="tone-ok small" role="status">{sent}</p>}
        {(build.error ?? keep.error) && <p className="error" role="alert">{(build.error ?? keep.error)!.message}</p>}
      </div>
    </Sheet>
  )
}
