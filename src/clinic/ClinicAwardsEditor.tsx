import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useId, useState, type ChangeEvent } from 'react'

import { api, ApiError, unwrap, upload, type Schemas } from '../api/client'
import { Loading, Spinner } from '../layout/Loading'
import { Select } from '../layout/Select'
import { useBlobUrl } from '../lib/useBlobUrl'
import { resizePhoto } from '../medical/thumb'
import './clinicSite.css'

type Award = Schemas['ClinicAwardsAward']

export const MAX_AWARDS = 30

type Doctor = { id?: number | null; fullName: string }

/** Год — четыре цифры или пусто. */
const yearOf = (s: string) => (/^\d{4}$/.test(s.trim()) ? Number(s.trim()) : null)

/**
 * «Сертификаты и награды» (V471 бэкенда): лицензия, дипломы, сертификаты — фото или скан с подписью, годом и врачом. До 30,
 * порядок стрелками, «Скрыть с сайта», удалить. На сайте клиники — раздел «Сертификаты и награды», у врача — на его странице.
 * Сжимаем как фото клиники (JPEG до 1600 px, чуть выше качество — чтобы читался текст). Меняет руководитель; остальные смотрят.
 * doctors — работающие врачи клиники (из страницы сайта): к кому привязать сертификат.
 */
export function ClinicAwardsEditor({ canEdit, doctors }: { canEdit: boolean; doctors: Doctor[] }) {
  const client = useQueryClient()
  const awards = useQuery({ queryKey: ['clinic-awards'], queryFn: () => unwrap(api.GET('/api/clinic/awards')) })
  const [title, setTitle] = useState('')
  const [year, setYear] = useState('')
  const [doctor, setDoctor] = useState('')
  const [error, setError] = useState('')
  const titleId = useId()
  const done = (list: Award[]) => {
    setError('')
    client.setQueryData(['clinic-awards'], list)
    // Сайт клиники в «Мой сайт» — заново: раздел появился, ушёл или поменялся
    void client.invalidateQueries({ queryKey: ['clinic-site'] })
  }
  const fail = (e: unknown) => setError(e instanceof ApiError ? Object.values(e.fieldErrors)[0] ?? e.message : 'Не получилось открыть файл — выберите фото или скан JPEG или PNG')
  const add = useMutation<Award[], Error, File>({
    mutationFn: async (file) => {
      const body = new FormData()
      body.append('photo', await resizePhoto(file, 1600, 0.86), 'award.jpg')
      body.append('title', title.trim())
      if (yearOf(year)) body.append('year', String(yearOf(year)))
      if (doctor) body.append('doctorId', doctor)
      return upload<Award[]>('/api/clinic/awards', body)
    },
    onSuccess: (list) => {
      setTitle('')
      setYear('')
      setDoctor('')
      done(list)
    },
    onError: fail,
  })
  const save = useMutation<Award[], ApiError, { a: Award; patch: Partial<Pick<Award, 'title' | 'year' | 'doctorId' | 'hidden'>> }>({
    mutationFn: ({ a, patch }) => {
      const next = { ...a, ...patch }
      return unwrap(api.PUT('/api/clinic/awards/{id}', {
        params: { path: { id: a.id } },
        body: { title: next.title, year: next.year ?? undefined, doctorId: next.doctorId ?? undefined, hidden: next.hidden },
      }))
    },
    onSuccess: done, onError: fail,
  })
  const order = useMutation<Award[], ApiError, number[]>({
    mutationFn: (ids) => unwrap(api.PUT('/api/clinic/awards/order', { body: { ids } })), onSuccess: done, onError: fail,
  })
  const remove = useMutation<Award[], ApiError, number>({
    mutationFn: (id) => unwrap(api.DELETE('/api/clinic/awards/{id}', { params: { path: { id } } })), onSuccess: done, onError: fail,
  })
  const list = awards.data ?? []
  const move = (i: number, d: -1 | 1) => {
    const ids = list.map((a) => a.id)
    const [id] = ids.splice(i, 1)
    ids.splice(i + d, 0, id!)
    order.mutate(ids)
  }
  const pick = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (!title.trim()) {
      setError('Сначала напишите подпись — что это за документ')
      document.getElementById(titleId)?.focus()
      return
    }
    add.mutate(file)
  }
  const shown = list.filter((a) => !a.hidden).length
  return (
    <section id="cs-field-awards" className="card-block about-card" aria-labelledby="cs-awards-head">
      <header className="about-card-head">
        <h2 id="cs-awards-head">Сертификаты и награды</h2>
        <p className="hint">Лицензия, дипломы, сертификаты курсов и конгрессов — раздел «Сертификаты и награды» на сайте клиники. Привязанные к врачу
          видны и на его странице. До {MAX_AWARDS}, фото или скан JPEG/PNG.</p>
      </header>
      <p className="tone-wait cs-photo-rule">📜 Только свои настоящие документы. Закройте на фото номера паспорта и личные данные, если они есть.</p>
      {awards.isPending && <Loading />}
      {awards.isSuccess && list.length === 0 && <p className="hint">Пока ничего нет — на сайте этого раздела не видно.</p>}
      {list.length > 0 && (
        <>
          <p className="hint small">На сайте показано: {shown} из {list.length}</p>
          <ol className="cs-photos cs-award-list">
            {list.map((a, i) => (
              <AwardItem key={a.id} a={a} i={i} last={i === list.length - 1} canEdit={canEdit} doctors={doctors} busy={order.isPending || remove.isPending || save.isPending}
                onSave={(patch) => save.mutate({ a, patch })} onMove={(d) => move(i, d)} onRemove={() => remove.mutate(a.id)} />
            ))}
          </ol>
        </>
      )}
      {canEdit && list.length < MAX_AWARDS && (
        <div className="cs-photo-add cs-award-add">
          <label className="field"><span>Подпись</span>
            <input id={titleId} value={title} maxLength={100} placeholder="Лицензия Минздрава КР" onChange={(e) => setTitle(e.target.value)} /></label>
          <label className="field cs-award-year"><span>Год (необязательно)</span>
            <input value={year} inputMode="numeric" maxLength={4} placeholder="2025" onChange={(e) => setYear(e.target.value.replace(/\D/g, ''))} /></label>
          {doctors.length > 0 && (
            <label className="field"><span>Врач (необязательно)</span>
              <Select aria-label="Врач нового сертификата" value={doctor} onChange={(e) => setDoctor(e.target.value)}>
                <option value="">Вся клиника</option>
                {doctors.filter((d) => d.id != null).map((d) => <option key={d.id} value={String(d.id)}>{d.fullName}</option>)}
              </Select></label>
          )}
          <label className="btn">
            {add.isPending ? <><Spinner />Загружаем…</> : '📜 Добавить сертификат'}
            <input type="file" accept="image/jpeg,image/png" className="sr-only" aria-label="Фото или скан сертификата" disabled={add.isPending} onChange={pick} />
          </label>
          <span className="hint">{list.length} из {MAX_AWARDS}</span>
        </div>
      )}
      {error && <p className="error" role="alert">{error}</p>}
    </section>
  )
}

function AwardItem({ a, i, last, canEdit, doctors, busy, onSave, onMove, onRemove }: {
  a: Award; i: number; last: boolean; canEdit: boolean; doctors: Doctor[]; busy: boolean
  onSave: (patch: Partial<Pick<Award, 'title' | 'year' | 'doctorId' | 'hidden'>>) => void; onMove: (d: -1 | 1) => void; onRemove: () => void
}) {
  const img = useBlobUrl(a.imageUrl)
  const n = i + 1
  const gone = a.doctorId != null && !doctors.some((d) => d.id === a.doctorId)
  return (
    <li className={`cs-photo cs-award-item${a.hidden ? ' is-hidden' : ''}`}>
      {img && img !== 'error' ? <img src={img.url} alt={a.title} loading="lazy" /> : <div className="cs-award-ph" aria-hidden="true">📜</div>}
      {a.hidden && <span className="chip cs-award-hidden">Скрыт с сайта</span>}
      <input className="cs-photo-caption" aria-label={`Подпись сертификата ${n}`} defaultValue={a.title} maxLength={100} disabled={!canEdit}
        onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== a.title) onSave({ title: v }) }} />
      <input className="cs-photo-caption" aria-label={`Год сертификата ${n}`} defaultValue={a.year ?? ''} inputMode="numeric" maxLength={4} placeholder="Год" disabled={!canEdit}
        onBlur={(e) => { const v = yearOf(e.target.value); if ((v ?? null) !== (a.year ?? null)) onSave({ year: v ?? undefined }) }} />
      {(doctors.length > 0 || a.doctorId != null) && (
        <Select aria-label={`Врач сертификата ${n}`} value={a.doctorId != null ? String(a.doctorId) : ''} disabled={!canEdit || busy}
          onChange={(e) => onSave({ doctorId: e.target.value ? Number(e.target.value) : undefined })}>
          <option value="">Вся клиника</option>
          {gone && <option value={String(a.doctorId)}>Врач больше не работает</option>}
          {doctors.filter((d) => d.id != null).map((d) => <option key={d.id} value={String(d.id)}>{d.fullName}</option>)}
        </Select>
      )}
      {canEdit && (
        <div className="cs-photo-actions">
          <button type="button" className="btn ghost cs-move" aria-label={`Сертификат ${n} раньше`} disabled={i === 0 || busy} onClick={() => onMove(-1)}>←</button>
          <button type="button" className="btn ghost cs-move" aria-label={`Сертификат ${n} позже`} disabled={last || busy} onClick={() => onMove(1)}>→</button>
          <button type="button" className="btn ghost" disabled={busy} onClick={() => onSave({ hidden: !a.hidden })}>{a.hidden ? 'Показать' : 'Скрыть'}</button>
          <button type="button" className="btn ghost danger" aria-label={`Удалить сертификат ${n}`} disabled={busy} onClick={onRemove}>Удалить</button>
        </div>
      )}
    </li>
  )
}
