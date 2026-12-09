import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import { api, ApiError, fetchBlob, unwrap, upload, type Schemas } from '../api/client'
import { ask } from '../lib/confirm'
import { isPdfFile, MAX_PDF_BYTES } from './pdf'
import { planFilesKey } from './planFiles'

type StepFile = Schemas['PlanStepFilesStepFile']

const sizeText = (bytes: number) => (bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1).replace('.', ',')} МБ` : `${Math.max(1, Math.round(bytes / 1024))} КБ`)

/**
 * PDF планировщика под этапом (Blue Sky Plan, coDiagnostiX): «Открыть» (в новой вкладке, с заголовком CRM, как снимки),
 * «Показать пациенту» (тогда он увидит файл в плане по ссылке и в Mini App), «Удалить». Тот же файл лежит в «Снимках и
 * фото». readOnly — ассистент: только открыть.
 */
export function StepFiles({ patientId, files, readOnly }: { patientId: number; files: StepFile[]; readOnly: boolean }) {
  const client = useQueryClient()
  const refresh = () => {
    void client.invalidateQueries({ queryKey: planFilesKey(patientId) })
    void client.invalidateQueries({ queryKey: ['files', patientId] })
  }
  const shown = useMutation<StepFile, ApiError, { id: number; on: boolean }>({
    mutationFn: ({ id, on }) => unwrap(api.PUT('/api/patients/{patientId}/plan/files/{fileId}', {
      params: { path: { patientId, fileId: id } }, body: { shownToPatient: on },
    })),
    onSuccess: refresh,
  })
  const remove = useMutation<unknown, ApiError, number>({
    mutationFn: (id) => unwrap(api.DELETE('/api/patients/{patientId}/plan/files/{fileId}', { params: { path: { patientId, fileId: id } } })),
    onSuccess: refresh,
  })
  const [openError, setOpenError] = useState(false)
  const open = async (f: StepFile) => {
    setOpenError(false)
    try {
      const blob = await fetchBlob(`/api/patients/${patientId}/files/${f.id}`)
      window.open(URL.createObjectURL(blob), '_blank', 'noopener')
    } catch {
      setOpenError(true)
    }
  }
  const error = shown.error ?? remove.error
  return (
    <ul className="plan-step-files" aria-label="PDF к этапу">
      {files.map((f, i) => (
        <li key={f.id} className="plan-file">
          <span className="file-pdf-icon" aria-hidden="true">PDF</span>
          <button type="button" className="link" onClick={() => void open(f)}>Открыть{files.length > 1 ? ` PDF ${i + 1}` : ' PDF'}</button>
          <span className="hint small">{sizeText(f.sizeBytes)}{f.createdBy ? ` · ${f.createdBy}` : ''}</span>
          <label className="check small">
            <input type="checkbox" checked={f.shownToPatient} disabled={readOnly || shown.isPending}
              onChange={(e) => shown.mutate({ id: f.id, on: e.target.checked })} />
            <span>Показать пациенту</span>
          </label>
          {!readOnly && f.canDelete && (
            <button type="button" className="link danger-link" disabled={remove.isPending}
              onClick={() => void ask('Удалить PDF у этапа? Он удалится и из «Снимков и фото».').then((ok) => ok && remove.mutate(f.id))}>
              Удалить
            </button>
          )}
        </li>
      ))}
      {openError && <li className="plan-file error small" role="alert">PDF не открылся — попробуйте ещё раз</li>}
      {error && <li className="plan-file error small" role="alert">{error.message}</li>}
    </ul>
  )
}

/**
 * «Прикрепить PDF» к этапу: отчёт из программы планирования. Только PDF до 10 МБ (сервер проверяет сам по первым байтам);
 * файлы проектов .bsp и картинки — нет: их пациенту и врачу без программы не открыть.
 */
export function StepPdfAttach({ patientId, step, onDone }: { patientId: number; step: Schemas['TreatmentStepView']; onDone: () => void }) {
  const client = useQueryClient()
  const [file, setFile] = useState<File | null>(null)
  const [show, setShow] = useState(false)
  const [problem, setProblem] = useState('')
  const save = useMutation<StepFile, ApiError>({
    mutationFn: () => {
      const form = new FormData()
      // Имя файла на сервер не отправляем: в имени отчёта планировщика бывает фамилия пациента
      form.append('file', file!, 'plan.pdf')
      form.append('shownToPatient', String(show))
      return upload<StepFile>(`/api/patients/${patientId}/plan/${step.id}/files`, form)
    },
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: planFilesKey(patientId) })
      void client.invalidateQueries({ queryKey: ['files', patientId] })
      onDone()
    },
  })
  const pick = (f: File | null) => {
    setProblem('')
    setFile(null)
    if (!f) return
    if (!isPdfFile(f)) setProblem('Нужен PDF-отчёт из программы планирования — файлы проектов (.bsp и др.) не принимаем')
    else if (f.size > MAX_PDF_BYTES) setProblem('Файл больше 10 МБ')
    else setFile(f)
  }
  const error = save.error ? Object.values(save.error.fieldErrors)[0] ?? save.error.message : problem
  return (
    <form className="plan-step-attach" aria-label={`PDF к этапу: ${step.title}`} onSubmit={(e) => { e.preventDefault(); if (file) save.mutate() }}>
      <p className="hint small">Отчёт Blue Sky Plan, coDiagnostiX или другой программы — PDF до 10 МБ.</p>
      <input type="file" accept="application/pdf,.pdf" aria-label="PDF-файл" onChange={(e) => pick(e.target.files?.[0] ?? null)} />
      <label className="check">
        <input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} />
        <span>Показать пациенту в плане</span>
      </label>
      {error && <p className="error small" role="alert">{error}</p>}
      <div className="actions">
        <button type="submit" className="btn primary" disabled={!file || save.isPending}>{save.isPending ? 'Загружаем…' : 'Прикрепить'}</button>
        <button type="button" className="btn" onClick={onDone}>Отмена</button>
      </div>
    </form>
  )
}
