import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'

import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { EmptyState } from '../layout/EmptyState'
import { Loading } from '../layout/Loading'
import { MonthPicker } from '../layout/MonthPicker'
import { plural } from '../lib/plural'
import { somText, todayIn } from '../lib/time'
import { hoursText } from './aiAdminText'
import './tishEffect.css'

type Report = Schemas['AiAdminReportView']

/** Ставка администратора — удобство руководителя на этом устройстве (не ПДн), в базе не храним. */
const RATE_KEY = 'tish.ai-admin.rate'

function readRate(): string {
  try {
    return localStorage.getItem(RATE_KEY) ?? ''
  } catch {
    return ''
  }
}

function writeRate(v: string) {
  try {
    if (v) localStorage.setItem(RATE_KEY, v)
    else localStorage.removeItem(RATE_KEY)
  } catch {
    // приватный режим — просто не запомним
  }
}

const talks = (n: number) => `${n} ${plural(n, 'разговор', 'разговора', 'разговоров')}`

/**
 * «ИИ-админ окупился» в «Касса → Аналитика» (бэкенд /api/bot-ai/report, 2026-12-17), только руководителю (иначе 403 — плитки нет).
 * За месяц: разговоры, которые ИИ закрыл сам или передал людям, записи / переносы / отмены по «✅ Да», передачи по причинам, ответы
 * вне часов клиники и в выходные, оценка сэкономленного времени — формула словами под числом (минуты — от сервера). Ставка
 * администратора в час — по желанию, тогда и в сомах. Данных за месяц нет — пустое состояние с объяснением, почему.
 */
export function AiAdminTile({ initialMonth }: { initialMonth: string }) {
  const max = todayIn().slice(0, 7)
  const [month, setMonth] = useState(initialMonth)
  const [rate, setRateRaw] = useState(readRate)
  const setRate = (v: string) => {
    const clean = v.replace(/\D/g, '').slice(0, 6)
    setRateRaw(clean)
    writeRate(clean)
  }
  const data = useQuery<Report, ApiError>({
    queryKey: ['bot-ai-report', month],
    queryFn: () => unwrap(api.GET('/api/bot-ai/report', { params: { query: { month } } })),
    retry: false,
  })
  if (data.error?.status === 403) return null
  const r = data.data
  return (
    <section className="card-block chart ai-admin-tile" aria-label="ИИ-админ окупился">
      <div className="tish-effect-head">
        <h2>ИИ-админ окупился</h2>
        <MonthPicker label="Месяц отчёта ИИ-админа" value={month} max={max} onChange={setMonth} />
      </div>
      {data.isPending ? <Loading /> : data.error ? <p className="error">{data.error.message}</p> : r && (
        r.conversations === 0 ? (
          <EmptyState compact title="За этот месяц ИИ-админ пациентам не отвечал">
            {r.botOn
              ? 'Ответы в боте включены, но пациенты в этом месяце не писали боту и в WhatsApp клиники. Как только напишут — здесь появятся числа.'
              : <>Включите «ИИ отвечает пациентам в боте»: «Настройки» → «Клиника в Tish» → «ИИ в клинике». Отчёт считает только настоящие
                переписки — без них показывать нечего.</>}
          </EmptyState>
        ) : <Body r={r} rate={rate} setRate={setRate} />
      )}
    </section>
  )
}

function Body({ r, rate, setRate }: { r: Report; rate: string; setRate: (v: string) => void }) {
  const actions = r.booked + r.rescheduled + r.cancelled
  const som = rate ? Math.round((r.savedMinutes / 60) * Number(rate)) : null
  return (
    <>
      <p className="chart-headline" aria-label="Сэкономлено">
        ≈ <b className="num">{hoursText(r.savedMinutes)}</b> <span className="hint">работы администратора</span>
        {som != null && som > 0 && <span className="hint"> · ≈ <span className="num">{somText(som)}</span></span>}
      </p>
      <ul className="tish-effect-parts" aria-label="Что сделал ИИ-админ">
        <li className="tish-effect-part">
          <span className="tish-effect-part-title">Закрыл сам</span>
          <b className="num">{r.closedByAi} из {r.conversations}</b>
          <span className="hint small">{talks(r.conversations)} за месяц (человек × день); в {r.closedByAi} людям ничего не передавал.
            Ответов без человека — {r.answers}{r.templateAnswers > 0 ? `, из них по шаблону (ИИ был недоступен) — ${r.templateAnswers}` : ''}.</span>
        </li>
        <li className="tish-effect-part">
          <span className="tish-effect-part-title">Записал без вас</span>
          <b className="num">{actions}</b>
          <span className="hint small">записей — {r.booked}, переносов — {r.rescheduled}, отмен — {r.cancelled}. Только по «✅ Да» пациента в боте;
            заявки вы подтверждали в расписании, как самозапись.</span>
        </li>
        <li className="tish-effect-part">
          <span className="tish-effect-part-title">Вне часов клиники</span>
          <b className="num">{r.offHours + r.weekend}</b>
          <span className="hint small">ответов: до открытия и после закрытия — {r.offHours}, в выходные дни клиники — {r.weekend}
            (часы и дни — «Клиника → Рабочее время»).</span>
        </li>
        <li className="tish-effect-part">
          <span className="tish-effect-part-title">Передал людям</span>
          <b className="num">{r.handedOff}</b>
          <span className="hint small">{talks(r.handedOff)}, передач — {r.handoffs}. Поводы — «Настройки → ИИ в клинике → Когда звать человека».</span>
        </li>
      </ul>
      {r.reasons.length > 0 && (
        <table className="table" aria-label="Передано людям по причинам">
          <thead><tr><th>Почему передал</th><th className="num">Раз</th></tr></thead>
          <tbody>
            {r.reasons.map((x) => (
              <tr key={x.reason ?? 'unknown'}><td>{x.label}</td><td className="num">{x.count}</td></tr>
            ))}
          </tbody>
        </table>
      )}
      <label className="hint small">Ставка администратора: <input type="text" inputMode="numeric" aria-label="Ставка администратора, сом в час"
        placeholder="—" style={{ width: '6em' }} value={rate} onChange={(e) => setRate(e.target.value)} /> сом в час — посчитаем и в сомах
        (хранится только на этом устройстве).</label>
      <details className="tish-effect-how">
        <summary>Как считаем</summary>
        <p>Сэкономлено = ответы без человека × {r.answerMinutes} мин + записи, переносы и отмены × ещё {r.actionMinutes} мин
          ({r.answers} × {r.answerMinutes} + {actions} × {r.actionMinutes} = {r.savedMinutes} мин). {r.answerMinutes} мин — прочитать сообщение, найти
          цену или время и ответить; {r.actionMinutes} мин — найти окно, внести в расписание и подтвердить. Это оценка, а не учёт времени:
          передачи людям не считаем — там отвечали вы.</p>
        <p>Разговор — переписка одного человека в боте или WhatsApp клиники за один день. Только настоящие сообщения пациентов
          за месяц по Бишкеку; имён и текста здесь нет.</p>
      </details>
    </>
  )
}
