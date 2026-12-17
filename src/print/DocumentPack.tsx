import { useMutation, useQuery } from '@tanstack/react-query'
import { useState } from 'react'

import { api, ApiError, fetchBlob, unwrap, type Schemas } from '../api/client'
import { Sheet } from '../layout/Sheet'
import { SendSheet } from '../medical/FileSend'
import { canShareFile, save } from './sheetFiles'
import './planSend.css'

type Part = Schemas['DocumentPacksOption']['part']
type FileView = Schemas['PatientFilesView']

/** Документы пакета словами — в порядке PDF (сервер — DocumentPacks.Part). */
const PART_TITLE: Record<Part, string> = {
  CONTRACT: 'Договор и согласие',
  PLAN: 'План лечения',
  ACT: 'Акт выполненных работ',
  RECEIPT: 'Квитанция об оплате',
  AFTERCARE: 'Рекомендации после приёма',
}

const FILE_NAME = 'dokumenty.pdf'

/**
 * «📄 Документы» (2026-12-17) в «⋯» карточки пациента и приёма: то, что программа уже умеет, — одним PDF. Галочками — договор и
 * согласие, план, акт, квитанция, рекомендации (памятки и назначения); недоступное этому сотруднику (нет плана, нет прав на
 * деньги) — серым с причиной. «Собрать PDF» → «Поделиться» (телефон) или «Скачать»; «Отправить пациенту» — PDF ложится в
 * медкарту файлом «Пакет документов» и уходит, как любой PDF медкарты: в бот файлом, ссылкой в WhatsApp или QR (на странице по
 * ссылке — без имени). Что внутри и права — решает сервер; PDF в браузере живёт только в этом окне.
 *
 * @param appointmentId приём для акта, квитанции и рекомендаций; не задан — последний состоявшийся
 * @param phone телефон пациента или представителя для WhatsApp
 */
export function DocumentPack({ patientId, appointmentId, phone, onClose }: {
  patientId: number; appointmentId?: number; phone?: string | null; onClose: () => void
}) {
  const options = useQuery({
    queryKey: ['document-pack', patientId, appointmentId ?? null],
    queryFn: () => unwrap(api.GET('/api/patients/{patientId}/documents', { params: { path: { patientId }, query: { appointmentId } } })),
    retry: false,
  })
  const [chosen, setChosen] = useState<Set<Part> | null>(null)
  const parts = options.data?.parts ?? []
  // По умолчанию отмечено всё доступное: врачу обычно нужно отдать всё, лишнее — снять
  const picked = chosen ?? new Set(parts.filter((p) => p.available).map((p) => p.part))
  const body = { appointmentId: options.data?.appointmentId, parts: parts.map((p) => p.part).filter((p) => picked.has(p)) }
  const toggle = (part: Part) => setChosen(() => {
    const next = new Set(picked)
    if (next.has(part)) next.delete(part)
    else next.add(part)
    return next
  })
  const [ready, setReady] = useState<{ file: File; url: string } | null>(null)
  const build = useMutation<Blob, ApiError>({
    mutationFn: () => fetchBlob(`/api/patients/${patientId}/documents/pdf`, body),
    onSuccess: (blob) => {
      if (ready) URL.revokeObjectURL(ready.url)
      setReady({ file: new File([blob], FILE_NAME, { type: 'application/pdf' }), url: URL.createObjectURL(blob) })
    },
  })
  const [saved, setSaved] = useState<FileView | null>(null)
  const [sent, setSent] = useState('')
  const keep = useMutation<FileView, ApiError>({
    mutationFn: () => unwrap(api.POST('/api/patients/{patientId}/documents/save', { params: { path: { patientId } }, body })),
    onSuccess: setSaved,
  })
  const close = () => {
    if (ready) URL.revokeObjectURL(ready.url)
    onClose()
  }
  if (saved) {
    return <SendSheet patientId={patientId} file={saved} phone={phone} onClose={close} onSent={setSent} />
  }
  const n = body.parts.length
  const busy = build.isPending || keep.isPending
  return (
    <Sheet label="Документы пациенту" title="📄 Документы пациенту" onClose={close}>
      <div className="plan-send doc-pack">
        <div className="plan-send-part">
          <span className="plan-send-label" id="doc-pack-what">Что положить · {n}</span>
          {options.isPending && <p className="hint">Смотрим, какие документы есть…</p>}
          {options.error && <p className="error" role="alert">{options.error.message}</p>}
          <div role="group" aria-labelledby="doc-pack-what" className="doc-pack-list">
            {parts.map((p) => (
              <label key={p.part} className={`check${p.available ? '' : ' muted'}`}>
                <input type="checkbox" disabled={!p.available || busy} checked={p.available && picked.has(p.part)}
                  onChange={() => { if (ready) URL.revokeObjectURL(ready.url); setReady(null); toggle(p.part) }} />
                {' '}{PART_TITLE[p.part]}
                {p.note && <span className="hint small"> — {p.note}</span>}
              </label>
            ))}
          </div>
        </div>
        <p className="hint small">Один PDF: первым листом — обложка с перечнем. Номер акта и квитанции выдаётся, как при печати.</p>
        <div className="actions plan-send-go">
          {ready ? (
            <>
              {canShareFile(ready.file) && (
                <button type="button" className="btn primary"
                  onClick={() => void navigator.share({ files: [ready.file], title: 'Документы' }).catch(() => undefined)}>📄 Поделиться PDF</button>
              )}
              <button type="button" className={canShareFile(ready.file) ? 'btn' : 'btn primary'} onClick={() => save(ready.url, FILE_NAME)}>⬇ Скачать PDF</button>
            </>
          ) : (
            <button type="button" className="btn primary" disabled={busy || n === 0} onClick={() => build.mutate()}>
              {build.isPending ? 'Собираем PDF…' : n === 0 ? 'Отметьте документы' : 'Собрать PDF'}
            </button>
          )}
          <button type="button" className="btn" disabled={busy || n === 0} onClick={() => keep.mutate()}>
            {keep.isPending ? 'Сохраняем…' : '📤 Отправить пациенту'}
          </button>
        </div>
        <p className="hint small">«Отправить пациенту» сохранит PDF в медкарту («Снимки и фото») и отправит в бот, ссылкой в WhatsApp или QR — на странице по ссылке нет имени.</p>
        {sent && <p className="tone-ok small" role="status">{sent}</p>}
        {(build.error ?? keep.error) && <p className="error" role="alert">{(build.error ?? keep.error)!.message}</p>}
      </div>
    </Sheet>
  )
}
