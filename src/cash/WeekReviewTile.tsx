import { useMutation } from '@tanstack/react-query'

import { api, unwrap, type ApiError, type Schemas } from '../api/client'
import './weekReview.css'

/**
 * «✨ Что делать на этой неделе» (этап 3 плана): руководитель нажимает — ИИ читает сводные числа клиники (приёмы, неявки,
 * оплаты, новые пациенты за 30 дней против предыдущих, записи на 7 дней) и советует 3–5 дел. Имён и телефонов в ИИ
 * нет; ответ нигде не хранится — нажали ещё раз, получили новый. Нет ключа или согласия клиники на ИИ — сервер отвечает 409
 * с понятным текстом. Только руководителю (иначе 403 — плитки нет в «Аналитике»).
 */
export function WeekReviewTile() {
  const review = useMutation<Schemas['WeekReviewView'], ApiError>({
    mutationFn: () => unwrap(api.POST('/api/finance/week-review')),
  })
  const r = review.data
  return (
    <section className="card-block week-review" aria-label="Что делать на этой неделе">
      <h2>Что делать на этой неделе</h2>
      {!r && <p className="hint small">ИИ прочитает сводные числа клиники за 30 дней и подскажет 3–5 дел. Имён и телефонов пациентов он не получает.</p>}
      {r && (
        <>
          <p className="week-review-summary">{r.summary}</p>
          <ol className="week-review-actions">
            {r.actions.map((a) => <li key={a.title}><b>{a.title}</b><span className="hint small">{a.why}</span></li>)}
          </ol>
        </>
      )}
      <button type="button" className="btn" disabled={review.isPending} onClick={() => review.mutate()}>
        {review.isPending ? 'Думаем…' : r ? '✨ Обновить разбор' : '✨ Разобрать неделю'}</button>
      {review.error && <p className="error" role="alert">{review.error.message}</p>}
    </section>
  )
}
