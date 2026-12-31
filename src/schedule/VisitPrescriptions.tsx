import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import { api, ApiError, unwrap, upload, type Schemas } from '../api/client'
import { Fold } from '../layout/Fold'
import { Sheet } from '../layout/Sheet'
import { contactPhone } from '../lib/guardian'
import { DocPreview } from '../print/DocPreview'
import { useWorkSave } from '../lib/workSave'
import { useVisitDraft } from './visitDrafts'
import { useUnsaved } from '../lib/unsaved'
import { PrescriptionPaper } from '../print/PrescriptionPaper'
import { PrintSheet } from '../print/PrintSheet'
import { allergyConflicts, prescriptionLine, PRESCRIPTION_TEMPLATES } from './prescriptions'
import { useAnamnesis } from '../api/anamnesis'

type Appointment = Schemas['AppointmentView']
type Item = Schemas['VisitPrescriptionsItem']
type Read = Schemas['VisitPrescriptionsRead']

/** Строка формы: дни — текстом, пока врач печатает. */
type Row = { drug: string; dose: string; how: string; days: string }

const EMPTY: Row = { drug: '', dose: '', how: '', days: '' }

function rowOf(i: Item): Row {
  return { drug: i.drug ?? '', dose: i.dose ?? '', how: i.how ?? '', days: i.days != null ? String(i.days) : '' }
}

function itemOf(r: Row): Item {
  const days = Number.parseInt(r.days, 10)
  return { drug: r.drug, dose: r.dose || undefined, how: r.how || undefined, days: Number.isFinite(days) ? days : undefined }
}

function filled(r: Row): boolean {
  return [r.drug, r.dose, r.how, r.days].some((v) => v.trim() !== '')
}

/**
 * «Назначения» в карточке приёма (V369): препарат, доза, как принимать, дни; шаблоны — одной кнопкой. Пишут врач приёма и
 * руководитель, другой врач пациента и ассистент только читают; регистратуре сервер не отдаёт (403 — блока нет).
 * «Распечатать назначения» — лист с шапкой клиники; после приёма пациент видит их в кабинете («Документы»). В Telegram и
 * WhatsApp назначения не отправляются: это медданные.
 */
export function VisitPrescriptions({ appointment: a }: { appointment: Appointment }) {
  const client = useQueryClient()
  const read = useQuery({
    queryKey: ['prescriptions', a.id],
    queryFn: () => unwrap(api.GET('/api/appointments/{id}/prescriptions', { params: { path: { id: a.id } } })),
    retry: false,
  })
  const anamnesis = useAnamnesis(a.patient.id ?? undefined)
  const allergy = (anamnesis.data?.items ?? []).find((i) => i.code === 'ALLERGY')
  const [rows, setRows] = useState<Row[] | null>(null)
  const [printing, setPrinting] = useState(false)
  const [sending, setSending] = useState(false)
  const save = useMutation<Read, ApiError, Item[]>({
    mutationFn: (items) => unwrap(api.PUT('/api/appointments/{id}/prescriptions', { params: { path: { id: a.id } }, body: { items } })),
    onSuccess: (saved) => {
      client.setQueryData(['prescriptions', a.id], saved)
      setRows(null)
    },
  })
  // «Дальше ›» (по шагам): открытая форма назначений — тем же PUT, что её «Сохранить»
  useWorkSave('prescriptions', rows == null ? null : () => save.mutateAsync(rows.filter(filled).map(itemOf)))
  // …и перед записью «Альтрона»: он дописывает к сохранённым назначениям
  useVisitDraft(a.id, 'prescriptions', rows?.some(filled) ? () => save.mutateAsync(rows.filter(filled).map(itemOf)) : null)
  // Заполненная и не сохранённая строка назначений: закрытие карточки спросит, а не сотрёт её
  useUnsaved(rows != null && rows.some(filled))

  if (read.isPending || read.error) return null
  const items = read.data.items ?? []
  const editing = rows != null
  const meta = items.length ? String(items.length) : 'нет'
  const sheet = printing && (
    <PrintSheet title="Назначения" onClose={() => setPrinting(false)}>
      {() => <PrescriptionPaper patient={a.patient.fullName} startAt={a.startAt} doctor={read.data.updatedBy} items={items} />}
    </PrintSheet>
  )

  // «Отправить пациенту» назначения листом-картинкой: в бот, «Поделиться» или WhatsApp (DocPreview → SheetSend)
  const sendSheet = sending && (
    <Sheet label="Отправить назначения пациенту" title="Назначения пациенту" onClose={() => setSending(false)}>
      <DocPreview label="назначения" text="" telegram={Boolean(a.patient.telegram)} phone={contactPhone(a.patient)} sendable={false} autoImage
        initialTab="paper"
        paper={{
          render: () => <PrescriptionPaper patient={a.patient.fullName} startAt={a.startAt} doctor={read.data.updatedBy} items={items} />,
          image: {
            fileName: 'naznacheniya.png',
            send: (png) => {
              const body = new FormData()
              body.append('image', png, 'naznacheniya.png')
              return upload(`/api/appointments/${a.id}/prescriptions/send-image`, body)
            },
          },
        }}
        onTelegram={() => undefined} onWhatsapp={() => undefined} onPrint={() => { setSending(false); setPrinting(true) }} />
    </Sheet>
  )

  if (!read.data.editable) {
    if (items.length === 0) return null
    return (
      <Fold title="Назначения" meta={meta}>
        <ol className="rx-list">{items.map((i, k) => <li key={k}>{prescriptionLine(i)}</li>)}</ol>
        {read.data.updatedBy && <p className="hint small">Врач: {read.data.updatedBy}</p>}
        <button type="button" className="btn small" onClick={() => setPrinting(true)}>🖨 Распечатать назначения</button>
        <button type="button" className="btn small" onClick={() => setSending(true)}>📤 Отправить пациенту</button>
        {sheet}
        {sendSheet}
      </Fold>
    )
  }

  const current = rows ?? items.map(rowOf)
  const set = (k: number, patch: Partial<Row>) => setRows(current.map((r, j) => (j === k ? { ...r, ...patch } : r)))
  const addTemplate = (t: Item[]) => setRows([...current.filter(filled), ...t.map(rowOf)])
  const error = save.error ? Object.values(save.error.fieldErrors)[0] ?? save.error.message : null
  // У пациента названа аллергия, а в назначениях похожий препарат — красная строка до «Сохранить» (решает врач)
  const risky = allergyConflicts(allergy?.yes || allergy?.text ? allergy.text ?? 'аллергия' : null, current.filter(filled).map((r) => r.drug))

  return (
    <Fold title="Назначения" meta={meta} defaultOpen={items.length > 0}>
      {!editing && (
        <>
          {items.length > 0 && <ol className="rx-list">{items.map((i, k) => <li key={k}>{prescriptionLine(i)}</li>)}</ol>}
          <p className="row">
            <button type="button" className="btn small" onClick={() => setRows(items.length ? items.map(rowOf) : [EMPTY])}>
              {items.length ? 'Изменить' : '＋ Добавить назначение'}</button>
            {items.length > 0 && <button type="button" className="btn small" onClick={() => setPrinting(true)}>🖨 Распечатать назначения</button>}
            {items.length > 0 && <button type="button" className="btn small" onClick={() => setSending(true)}>📤 Отправить пациенту</button>}
          </p>
        </>
      )}
      {editing && (
        <form className="form rx-form" aria-label="Назначения к приёму"
          onSubmit={(e) => { e.preventDefault(); save.mutate(current.filter(filled).map(itemOf)) }}>
          <div className="rx-templates" role="group" aria-label="Шаблоны назначений">
            {PRESCRIPTION_TEMPLATES.map((t) => (
              <button key={t.name} type="button" className="chip" onClick={() => addTemplate(t.items)}>＋ {t.name}</button>
            ))}
          </div>
          {current.map((r, k) => (
            <fieldset key={k} className="rx-row" aria-label={`Назначение ${k + 1}`}>
              <input aria-label="Препарат" placeholder="Препарат" maxLength={100} value={r.drug} onChange={(e) => set(k, { drug: e.target.value })} />
              <input aria-label="Доза" placeholder="Доза" maxLength={60} value={r.dose} onChange={(e) => set(k, { dose: e.target.value })} />
              <input aria-label="Дней" placeholder="Дней" inputMode="numeric" value={r.days}
                onChange={(e) => set(k, { days: e.target.value.replace(/\D/g, '').slice(0, 3) })} />
              <input className="rx-how" aria-label="Как принимать" placeholder="Как принимать" maxLength={200} value={r.how}
                onChange={(e) => set(k, { how: e.target.value })} />
              <button type="button" className="link danger" aria-label={`Убрать назначение ${k + 1}`}
                onClick={() => setRows(current.filter((_, j) => j !== k))}>Убрать</button>
            </fieldset>
          ))}
          {current.length < 20 && (
            <button type="button" className="link" onClick={() => setRows([...current, EMPTY])}>＋ Ещё строка</button>
          )}
          {risky.length > 0 && (
            <p className="error" role="alert">⚠ У пациента аллергия{allergy?.text ? `: ${allergy.text}` : ''} — проверьте препарат: {risky.join(', ')}</p>
          )}
          <p className="hint small">Шаблон — только заготовка: дозу и дни подберите под пациента.</p>
          {error && <p className="error" role="alert">{error}</p>}
          <p className="row">
            <button type="submit" className="btn primary" disabled={save.isPending}>Сохранить</button>
            <button type="button" className="btn" onClick={() => { setRows(null); save.reset() }}>Отмена</button>
          </p>
        </form>
      )}
      {sheet}
      {sendSheet}
    </Fold>
  )
}
