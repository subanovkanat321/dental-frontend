import { useQuery } from '@tanstack/react-query'

import { api, unwrap } from '../api/client'
import { PLAN_STATUS_TEXT } from '../patients/groupsModel'
import { plural } from '../lib/plural'
import { shortDate, somText } from '../lib/time'
import './expensivePlans.css'

/**
 * «Потенциал лечения» в «Аналитике» (бэклог 2026-12-16, отчёты руководителю): сколько денег лежит в живых планах
 * (предложен, согласован, в работе — без завершённых и отказов), сколько из этого без записи, по этапам и кого позвать
 * первым — больше осталось сделать, выше. Права — как у «Дорогих планов»: врач — свои пациенты, руководитель и
 * регистратура — все, ассистенту сервер отвечает 403 — плитки нет. Живых планов нет — плитки нет.
 */
export function PotentialTile({ onOpenPatient }: { onOpenPatient?: (patientId: number) => void }) {
  const data = useQuery({
    queryKey: ['plans', 'potential'],
    queryFn: () => unwrap(api.GET('/api/plans/potential', { params: { query: { limit: 10 } } })),
    retry: false,
  })
  const r = data.data
  if (!r || r.all.count === 0) return null
  const stages = [['Предложен', r.proposed], ['Согласован', r.agreed], ['В работе', r.inProgress]] as const
  return (
    <section className="card-block chart" aria-label="Потенциал лечения">
      <h2>Потенциал лечения</h2>
      <p className="chart-headline">
        <b className="num">{somText(r.all.leftSom)}</b>
        <span className="hint"> осталось сделать в <span className="num">{r.all.count}</span> {plural(r.all.count, 'плане', 'планах', 'планах')}</span>
      </p>
      {r.notBooked.count > 0 && (
        <p className="hint small">Из них без записи: <span className="num">{somText(r.notBooked.leftSom)}</span> · {r.notBooked.count} {plural(r.notBooked.count, 'пациент', 'пациента', 'пациентов')}</p>
      )}
      {/* Доли этапов в сумме: полоса, цвета — в строке ниже по порядку */}
      {r.all.leftSom > 0 && (
        <div className="potential-bar" aria-hidden="true">
          {stages.map(([title, s], i) => s.leftSom > 0 && <span key={title} className={`seg-${i}`} style={{ width: `${(s.leftSom / r.all.leftSom) * 100}%` }} />)}
        </div>
      )}
      {/* Числа не переносятся (.num), а вся строка — переносится: иначе на телефоне экран уезжал вбок (2026-12-17) */}
      <p className="hint small" aria-label="По этапам">
        {stages.map(([title, s], k) => [title, s, k] as const).filter(([, s]) => s.count > 0).map(([title, s, k], i) => (
          <span key={title}>{i > 0 && ' · '}<i className={`potential-dot seg-${k}`} aria-hidden="true" />{title}: <span className="num">{somText(s.leftSom)}</span> ({s.count})</span>
        ))}
      </p>
      {r.call.length > 0 && (
        <>
          <h3 className="small">Кого позвать первым</h3>
          <ul className="plain-list expensive-plans" aria-label="Кого позвать первым">
            {r.call.map((p) => (
              <li key={p.patientId}>
                <span>{onOpenPatient
                  ? <button type="button" className="link" onClick={() => onOpenPatient(p.patientId)}>{p.fullName}</button>
                  : p.fullName}</span>
                <span className="ep-sum num">{somText(p.leftSom)}</span>
                <span className="ep-meta">
                  {PLAN_STATUS_TEXT[p.status]}
                  {p.lastVisit ? ` · визит ${shortDate(p.lastVisit)}` : ' · визитов не было'}
                  {p.doctor && ` · ${p.doctor}`}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
      <p className="hint small">Сумма — что осталось сделать по плану, без завершённых и отказов. Позвонить или написать — <a href="#/patients/comeback">«Позвать снова»</a>.</p>
    </section>
  )
}
