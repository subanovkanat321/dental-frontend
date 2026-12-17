import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import { api, unwrap, type ApiError } from '../api/client'
import { shortDate } from '../lib/time'
import { TASKS, type Task } from '../tasks/api'
import { useToothWatches, WATCH_PERIODS, WATCH_REASONS, watchDue, watchReason, watchTitle } from './toothWatchModel'

/**
 * Зуб «под наблюдением» (2026-12-17): не лечим сейчас, но пересмотрим через 3–12 месяцев (начальный кариес, трещина…).
 * Это обычная задача врачу («Пересмотреть зуб 36: начальный кариес») с номером зуба: напоминает в срок, как любая
 * задача, а пока она открыта — значок на карте зубов и строка «Под наблюдением» над картой. «Посмотрел» — задача
 * выполнена, значок уходит.
 */

/** Блок в карточке зуба: «Под наблюдением до …» с «Посмотрел» или кнопка «Поставить под наблюдение». */
export function ToothWatch({ patientId, number }: { patientId: number; number: number }) {
  const watch = useToothWatches(patientId).get(number)
  const client = useQueryClient()
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState('')
  const [months, setMonths] = useState(6)
  const done = () => void client.invalidateQueries({ queryKey: TASKS })
  const create = useMutation<Task, ApiError>({
    mutationFn: () => unwrap(api.POST('/api/tasks', {
      body: { title: watchTitle(number, reason), dueAt: watchDue(months), patientId, tooth: number },
    })),
    onSuccess: () => { setOpen(false); setReason(''); done() },
  })
  const close = useMutation<Task, ApiError, number>({
    mutationFn: (id) => unwrap(api.POST('/api/tasks/{id}/done', { params: { path: { id } } })),
    onSuccess: done,
  })
  const error = create.error ?? close.error

  if (watch) {
    const why = watchReason(watch)
    return (
      <div className="tooth-watch-box" role="group" aria-label="Под наблюдением">
        <p>
          <b>🔍 Под наблюдением</b>{why ? <> — {why}</> : null}
          {watch.dueAt && <span className={watch.overdue ? 'tooth-watch-due overdue' : 'tooth-watch-due'}>
            {watch.overdue ? 'пора пересмотреть' : 'пересмотреть'} {shortDate(watch.dueAt)}</span>}
        </p>
        <button type="button" className="btn small" disabled={close.isPending} onClick={() => close.mutate(watch.id)}
          title="Задача «пересмотреть» станет выполненной, значок с зуба уйдёт">Посмотрел — снять</button>
        {error && <p className="error" role="alert">{error.message}</p>}
      </div>
    )
  }
  if (!open) {
    return (
      <button type="button" className="btn small tooth-watch-open" onClick={() => setOpen(true)}
        title="Не лечим сейчас — пересмотрим позже: вам придёт задача-напоминание">🔍 Поставить под наблюдение</button>
    )
  }
  return (
    <div className="tooth-watch-box" role="group" aria-label="Поставить под наблюдение">
      <p className="hint">Не лечим сейчас — пересмотрим позже. Вам придёт задача-напоминание, на карте у зуба будет значок 🔍.</p>
      <div className="segments wrap" role="group" aria-label="Почему">
        {WATCH_REASONS.map((r) => (
          <button key={r} type="button" aria-pressed={reason === r} onClick={() => setReason(reason === r ? '' : r)}>{r}</button>
        ))}
      </div>
      <label className="field"><span>Или своими словами</span>
        <input value={reason} maxLength={120} onChange={(e) => setReason(e.target.value)} placeholder="например, пятно на эмали" />
      </label>
      <div className="segments" role="group" aria-label="Когда пересмотреть">
        {WATCH_PERIODS.map((p) => (
          <button key={p.months} type="button" aria-pressed={months === p.months} onClick={() => setMonths(p.months)}>через {p.text}</button>
        ))}
      </div>
      {error && <p className="error" role="alert">{Object.values(create.error?.fieldErrors ?? {})[0] ?? error.message}</p>}
      <div className="actions">
        <button type="button" className="btn primary" disabled={create.isPending} onClick={() => create.mutate()}>Поставить под наблюдение</button>
        <button type="button" className="btn" onClick={() => setOpen(false)}>Отмена</button>
      </div>
    </div>
  )
}

/** Строка над картой: «Под наблюдением: 36 · 47» — нажатие открывает зуб. */
export function WatchLine({ watches, onTooth }: { watches: Map<number, Task>; onTooth: (n: number) => void }) {
  if (!watches.size) return null
  const list = [...watches.values()].sort((a, b) => (a.tooth ?? 0) - (b.tooth ?? 0))
  return (
    <p className="tooth-watch-line">
      <b>🔍 Под наблюдением:</b>{' '}
      {list.map((t, i) => (
        <span key={t.id}>
          {i > 0 && ' · '}
          <button type="button" className={t.overdue ? 'link overdue' : 'link'} onClick={() => onTooth(t.tooth!)}
            title={t.dueAt ? `${t.title} — до ${shortDate(t.dueAt)}` : t.title}>
            {t.tooth}{t.overdue ? ' (пора)' : ''}
          </button>
        </span>
      ))}
    </p>
  )
}
