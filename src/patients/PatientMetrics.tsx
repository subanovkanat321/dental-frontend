import type { Schemas } from '../api/client'
import { plural } from '../lib/plural'
import { shortDate } from '../lib/time'

type Metrics = Schemas['PatientCardMetrics']

/**
 * Строка-метрики под именем пациента (2026-12-07, по разбору конкурентов): «5 визитов · отмены и неявки 40% · последний
 * визит 12 нояб 2025» и значок «часто отменяет». Всё считает сервер (PatientCard.Metrics) из тех же приёмов карточки;
 * отмены клиникой и дубли записи в процент не идут. Пациент ещё ни разу не приходил и не отменял — строки нет.
 */
export function PatientMetrics({ metrics }: { metrics: Metrics | undefined }) {
  if (!metrics || (metrics.visits === 0 && metrics.counted === 0)) return null
  const parts = [
    `${metrics.visits} ${plural(metrics.visits, 'визит', 'визита', 'визитов')}`,
    metrics.missedPercent != null ? `отмены и неявки ${metrics.missedPercent}%` : null,
    metrics.lastVisitAt ? `последний визит ${shortDate(metrics.lastVisitAt)}` : null,
  ].filter(Boolean)
  return (
    <p className="patient-metrics hint" aria-label="Визиты пациента">
      <span className="num">{parts.join(' · ')}</span>
      {metrics.oftenCancels && (
        <span className="patient-often-cancels" title="Отмены и неявки — 30% и больше (из 3 приёмов и больше)">часто отменяет</span>
      )}
    </p>
  )
}
