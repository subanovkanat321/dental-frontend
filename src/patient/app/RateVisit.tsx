import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import { api, ApiError, unwrap } from '../../api/client'
import { LineIcon } from '../../layout/LineIcon'
import type { CT } from '../cabinet/texts'

/**
 * «Оцените приём» под недавним визитом без оценки (сервер говорит canRate: состоялся, оценки нет, не старше 14 дней). Тот же
 * бэкенд и те же правила, что у страницы по ссылке /r/…: одна оценка на приём, отзыв до 1000 символов, «показать на сайте
 * клиники» — только галочкой (по умолчанию нет). Уже оценил в боте — сервер ответит 409, покажем «уже сохранена».
 */
export function RateVisit({ id, t }: { id: number; t: CT }) {
  const qc = useQueryClient()
  const [rating, setRating] = useState(0)
  const [comment, setComment] = useState('')
  const [published, setPublished] = useState(false)
  const rate = useMutation({
    mutationFn: () => unwrap(api.POST('/api/patient/visits/{id}/review', {
      params: { path: { id } }, body: { rating, comment: comment.trim() || undefined, published },
    })),
    onSettled: () => qc.invalidateQueries({ queryKey: ['patient-smile'] }),
  })
  const already = rate.error instanceof ApiError && rate.error.status === 409
  if (rate.isSuccess || already) {
    return <p className="pa-banner is-ok" role="status"><LineIcon name="check" size={18} />{already ? t('rateAlready') : t('rateThanks')}</p>
  }
  const error = rate.error instanceof ApiError ? rate.error.fieldErrors.comment ?? rate.error.fieldErrors.rating ?? rate.error.message
    : rate.error ? t('noConnection') : null
  return (
    <form className="pa-rate" aria-label={t('rateTitle')} onSubmit={(e) => { e.preventDefault(); if (rating) rate.mutate() }}>
      <p><strong>{t('rateTitle')}</strong></p>
      <div className="pa-stars" role="group" aria-label={t('rateTitle')}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" aria-pressed={rating >= n} aria-label={t('rateStar', { n })} disabled={rate.isPending}
            onClick={() => setRating(n)}><LineIcon name="star" size={26} /></button>
        ))}
      </div>
      {rating > 0 && (
        <>
          <label className="field">
            <span>{rating >= 4 ? t('rateGood') : t('rateBad')}</span>
            <textarea rows={3} maxLength={1000} value={comment} onChange={(e) => setComment(e.target.value)} />
          </label>
          <label className="consent">
            <input type="checkbox" checked={published} onChange={(e) => setPublished(e.target.checked)} />
            {' '}<span>{t('ratePublish')}</span>
          </label>
          <button type="submit" className="btn primary small" disabled={rate.isPending}>{t('rateSend')}</button>
        </>
      )}
      {error && <p className="error" role="alert">{error}</p>}
    </form>
  )
}
