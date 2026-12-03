import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'

import { api, unwrap, type ApiError } from '../api/client'
import { Sheet } from '../layout/Sheet'
import './ratingEdit.css'

/** Причины одной кнопкой: так владелец платформы чаще всего меняет или сбрасывает оценку. */
const RATING_REASONS = ['Тестовая оценка', 'Поставлена по ошибке', 'По просьбе пациента']

type Mode = 'change' | 'reset'

/**
 * «Изменить оценку…» и «Сбросить оценку…» — только владелец платформы (V316 бэкенда; клиника получит 403). Один и тот же
 * диалог в «Платформа → Отзывы → Все оценки» и в карточке приёма у строки оценки. Причина обязательна — она уходит в
 * журнал клиники вместе с «было → стало». Сброс — как будто пациент не оценивал: пропадают и оценка, и его отзыв
 * словами, и ответ клиники; пациент может оценить снова той же ссылкой или кнопкой в боте.
 */
export function RatingTools({ appointmentId, rating, onDone }: {
  appointmentId: number
  rating: number
  /** После сохранения: перечитать список или приём */
  onDone: () => void
}) {
  const [mode, setMode] = useState<Mode | null>(null)
  return (
    <>
      <button type="button" className="btn small ghost" onClick={() => setMode('change')}>Изменить оценку…</button>
      <button type="button" className="btn small ghost" onClick={() => setMode('reset')}>Сбросить оценку…</button>
      {mode && (
        <RatingSheet mode={mode} appointmentId={appointmentId} rating={rating} onClose={() => setMode(null)}
          onDone={() => { setMode(null); onDone() }} />
      )}
    </>
  )
}

function RatingSheet({ mode, appointmentId, rating, onClose, onDone }: {
  mode: Mode
  appointmentId: number
  rating: number
  onClose: () => void
  onDone: () => void
}) {
  const [stars, setStars] = useState(rating)
  const [reason, setReason] = useState('')
  const save = useMutation<unknown, ApiError>({
    mutationFn: () => mode === 'change'
      ? unwrap(api.PUT('/api/platform/reviews/{id}/rating', { params: { path: { id: appointmentId } }, body: { rating: stars, reason } }))
      : unwrap(api.POST('/api/platform/reviews/{id}/rating/reset', { params: { path: { id: appointmentId } }, body: { reason } })),
    onSuccess: onDone,
  })
  const title = mode === 'change' ? 'Изменить оценку' : 'Сбросить оценку'
  const same = mode === 'change' && stars === rating
  const fieldError = save.error?.fieldErrors.reason ?? save.error?.fieldErrors.rating
  return (
    <Sheet label={title} title={title} onClose={onClose}>
      <form className="rating-edit" onSubmit={(e) => { e.preventDefault(); save.mutate() }}>
        {mode === 'change' ? (
          <>
            <div className="rating-edit-stars" role="group" aria-label="Новая оценка">
              {[1, 2, 3, 4, 5].map((n) => (
                <button key={n} type="button" className={`rating-edit-star${n <= stars ? ' on' : ''}`} aria-pressed={n === stars}
                  aria-label={`${n} из 5`} onClick={() => setStars(n)}>★</button>
              ))}
            </div>
            <p className="hint small">Было {rating} из 5. Врачу ничего не придёт, средняя оценка пересчитается сама. В списке платформы
              будет пометка «изменено владельцем платформы», на сайте её нет.</p>
          </>
        ) : (
          <p className="hint">Оценка {rating} из 5 пропадёт вместе с отзывом пациента словами и ответом клиники — как будто пациент
            не оценивал. Он сможет оценить снова той же ссылкой или кнопкой в боте.</p>
        )}
        <label className="field"><span>Причина (видна в журнале клиники)</span>
          <input value={reason} maxLength={200} required onChange={(e) => setReason(e.target.value)} placeholder="Почему меняем" /></label>
        <div className="day-quick">
          {RATING_REASONS.map((q) => (
            <button key={q} type="button" className="chip" aria-pressed={reason === q}
              onClick={() => setReason(q)}>{q}</button>
          ))}
        </div>
        {(fieldError ?? save.error?.message) && <p className="error" role="alert">{fieldError ?? save.error?.message}</p>}
        <div className="actions">
          <button type="submit" className={`btn ${mode === 'reset' ? 'danger' : 'primary'}`}
            disabled={save.isPending || !reason.trim() || same}>{mode === 'change' ? 'Сохранить оценку' : 'Сбросить оценку'}</button>
          <button type="button" className="btn ghost" onClick={onClose}>Отмена</button>
        </div>
      </form>
    </Sheet>
  )
}
