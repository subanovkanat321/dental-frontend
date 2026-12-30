import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useId, useState, type ChangeEvent } from 'react'

import { DateInput } from '../layout/DateInput'
import { api, ApiError, fetchBlob, unwrap, upload, type Schemas } from '../api/client'
import { Loading, Spinner } from '../layout/Loading'
import { Select } from '../layout/Select'
import { resizePhoto } from '../medical/thumb'
import { DOCUMENT_CATEGORIES, MAX_DOCUMENTS, expiry, type Category } from './documents'
import './clinicSite.css'

type Doc = Schemas['ClinicDocumentsDocument']

const dateRu = (s: string) => s.split('-').reverse().join('.')

/**
 * «Документы клиники» (V500 бэкенда): лицензии, договоры (в том числе на вывоз медицинских отходов), акты — скан или фото,
 * чтобы при проверке показать из приложения. Не публичные: видят сотрудники, добавляет и правит руководитель. Фото сжимаем
 * (JPEG 1600 px), PDF отправляем как есть (до 8 МБ). «Срок до» — подсказка «истёк / истекает», напоминаний нет.
 */
export function ClinicDocumentsEditor({ canEdit }: { canEdit: boolean }) {
  const client = useQueryClient()
  const docs = useQuery({ queryKey: ['clinic-documents'], queryFn: () => unwrap(api.GET('/api/clinic/documents')) })
  const [category, setCategory] = useState<Category>('LICENSE')
  const [title, setTitle] = useState('')
  const [counterparty, setCounterparty] = useState('')
  const [number, setNumber] = useState('')
  const [until, setUntil] = useState('')
  const [error, setError] = useState('')
  const titleId = useId()
  const done = (list: Doc[]) => {
    setError('')
    client.setQueryData(['clinic-documents'], list)
  }
  const fail = (e: unknown) => setError(e instanceof ApiError ? Object.values(e.fieldErrors)[0] ?? e.message : 'Не получилось — выберите PDF или фото JPEG/PNG')
  const add = useMutation<Doc[], Error, File>({
    mutationFn: async (file) => {
      const body = new FormData()
      body.append('file', file.type === 'application/pdf' ? file : await resizePhoto(file, 1600, 0.86), file.type === 'application/pdf' ? 'document.pdf' : 'document.jpg')
      body.append('category', category)
      body.append('title', title.trim())
      if (counterparty.trim()) body.append('counterparty', counterparty.trim())
      if (number.trim()) body.append('number', number.trim())
      if (until) body.append('validUntil', until)
      return upload<Doc[]>('/api/clinic/documents', body)
    },
    onSuccess: (list) => {
      setTitle('')
      setCounterparty('')
      setNumber('')
      setUntil('')
      done(list)
    },
    onError: fail,
  })
  const remove = useMutation<Doc[], ApiError, number>({
    mutationFn: (id) => unwrap(api.DELETE('/api/clinic/documents/{id}', { params: { path: { id } } })), onSuccess: done, onError: fail,
  })
  const save = useMutation<Doc[], ApiError, { d: Doc; patch: Partial<Pick<Doc, 'category' | 'title' | 'counterparty' | 'number' | 'validUntil'>> }>({
    mutationFn: ({ d, patch }) => {
      const n = { ...d, ...patch }
      return unwrap(api.PUT('/api/clinic/documents/{id}', {
        params: { path: { id: d.id } },
        body: { category: n.category, title: n.title, counterparty: n.counterparty ?? undefined, number: n.number ?? undefined, validUntil: n.validUntil ?? undefined },
      }))
    },
    onSuccess: done, onError: fail,
  })
  const pick = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (!title.trim()) {
      setError('Сначала напишите название — что это за документ')
      document.getElementById(titleId)?.focus()
      return
    }
    add.mutate(file)
  }
  const [opening, setOpening] = useState<number | null>(null)
  /** Окно открываем сразу по нажатию (иначе телефон блокирует), файл подставляем, когда придёт. */
  const open = async (d: Doc) => {
    const win = window.open('', '_blank')
    setOpening(d.id)
    try {
      const url = URL.createObjectURL(await fetchBlob(d.fileUrl))
      if (win) win.location.replace(url)
      else window.location.assign(url)
      setTimeout(() => URL.revokeObjectURL(url), 60_000)
    } catch {
      win?.close()
      setError('Не получилось открыть файл — попробуйте ещё раз')
    } finally {
      setOpening(null)
    }
  }
  const list = docs.data ?? []
  const busy = remove.isPending || save.isPending
  return (
    <section id="cs-field-documents" className="card-block about-card" aria-labelledby="cs-documents-head">
      <header className="about-card-head">
        <h2 id="cs-documents-head">Документы клиники</h2>
        <p className="hint">Лицензии, договоры (в том числе на вывоз медицинских отходов), санитарные и пожарные акты. Не для сайта: видят только
          сотрудники — чтобы при проверке открыть документ с телефона. PDF или фото, до {MAX_DOCUMENTS} документов.</p>
      </header>
      {docs.isPending && <Loading />}
      {docs.isSuccess && list.length === 0 && <p className="hint">Пока ничего нет. Начните с лицензии и договора на вывоз отходов.</p>}
      {DOCUMENT_CATEGORIES.map((c) => {
        const items = list.filter((d) => d.category === c.key)
        return items.length === 0 ? null : (
          <div key={c.key} className="doc-group">
            <h3 className="doc-group-head">{c.label}</h3>
            <ul className="doc-list">
              {items.map((d) => <DocItem key={d.id} d={d} canEdit={canEdit} busy={busy || opening === d.id} onOpen={() => void open(d)}
                onSave={(patch) => save.mutate({ d, patch })} onRemove={() => remove.mutate(d.id)} />)}
            </ul>
          </div>
        )
      })}
      {canEdit && list.length < MAX_DOCUMENTS && (
        <div className="cs-photo-add cs-award-add">
          <label className="field"><span>Раздел</span>
            <Select aria-label="Раздел документа" value={category} onChange={(e) => setCategory(e.target.value as Category)}>
              {DOCUMENT_CATEGORIES.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
            </Select></label>
          <label className="field"><span>Название</span>
            <input id={titleId} value={title} maxLength={100} placeholder="Договор на вывоз отходов" onChange={(e) => setTitle(e.target.value)} /></label>
          <label className="field"><span>Организация (необязательно)</span>
            <input value={counterparty} maxLength={100} placeholder="ОсОО «Название»" onChange={(e) => setCounterparty(e.target.value)} /></label>
          <label className="field"><span>Номер (необязательно)</span>
            <input value={number} maxLength={50} placeholder="15/2026" onChange={(e) => setNumber(e.target.value)} /></label>
          <label className="field"><span>Действует до (необязательно)</span>
            <DateInput value={until} onChange={(e) => setUntil(e.target.value)} /></label>
          <label className="btn">
            {add.isPending ? <><Spinner />Загружаем…</> : '🗂 Добавить документ'}
            <input type="file" accept="application/pdf,image/jpeg,image/png" className="sr-only" aria-label="Файл документа: PDF или фото" disabled={add.isPending} onChange={pick} />
          </label>
          <span className="hint">{list.length} из {MAX_DOCUMENTS}</span>
        </div>
      )}
      {error && <p className="error" role="alert">{error}</p>}
    </section>
  )
}

function DocItem({ d, canEdit, busy, onOpen, onSave, onRemove }: {
  d: Doc; canEdit: boolean; busy: boolean
  onSave: (patch: Partial<Pick<Doc, 'title' | 'counterparty' | 'number' | 'validUntil'>>) => void; onOpen: () => void; onRemove: () => void
}) {
  const late = expiry(d.validUntil)
  const meta = [d.counterparty, d.number && `№ ${d.number}`, d.validUntil ? `до ${dateRu(d.validUntil)}` : 'бессрочно'].filter(Boolean).join(' · ')
  return (
    <li className="doc-item">
      <button type="button" className="doc-open" disabled={busy} onClick={onOpen} aria-label={`Открыть: ${d.title}`}>
        <span className="doc-icon" aria-hidden="true">{d.pdf ? '📄' : '🖼'}</span>
        <span className="doc-text"><strong>{d.title}</strong><small>{meta}</small></span>
      </button>
      {late && <span className={`chip${late.late ? ' tone-late' : ''}`}>{late.text}</span>}
      {canEdit && (
        <div className="cs-photo-actions">
          <button type="button" className="btn ghost" disabled={busy} onClick={() => {
            const t = window.prompt('Название', d.title)?.trim()
            if (t && t !== d.title) onSave({ title: t })
          }}>Название</button>
          <button type="button" className="btn ghost" disabled={busy} onClick={() => {
            const c = window.prompt('Организация', d.counterparty ?? '')
            if (c !== null && c.trim() !== (d.counterparty ?? '')) onSave({ counterparty: c.trim() || undefined })
          }}>Организация</button>
          <button type="button" className="btn ghost" disabled={busy} onClick={() => {
            const v = window.prompt('Действует до (ГГГГ-ММ-ДД), пусто — бессрочно', d.validUntil ?? '')
            if (v !== null && /^(\d{4}-\d{2}-\d{2})?$/.test(v.trim()) && v.trim() !== (d.validUntil ?? '')) onSave({ validUntil: v.trim() || undefined })
          }}>Срок</button>
          <button type="button" className="btn ghost danger" aria-label={`Удалить: ${d.title}`} disabled={busy} onClick={() => {
            if (window.confirm(`Удалить «${d.title}»?`)) onRemove()
          }}>Удалить</button>
        </div>
      )}
    </li>
  )
}
