import { useState } from 'react'

import { somNumber } from '../lib/time'
import { LOSS_DEFAULTS, monthlyLoss } from './lossCalc'

/**
 * «Сколько стоят пустые кресла» на /compare (2026-12-17, строка бэклога «Сайт для клиник: доводы, сравнение, калькулятор»,
 * Solwees 1: «пропущенные обращения × средний чек»). Честно: это грубая оценка, процент «вернём» Tish не обещает. ЧЕРНОВИК
 * ТЕКСТА ДЛЯ ВЛАДЕЛЬЦА.
 */
export function LossCalculator() {
  const id = 'loss'
  const [noShows, setNoShows] = useState<string>(String(LOSS_DEFAULTS.noShows))
  const [missed, setMissed] = useState<string>(String(LOSS_DEFAULTS.missed))
  const [check, setCheck] = useState<string>(String(LOSS_DEFAULTS.check))
  const month = monthlyLoss(Number(noShows), Number(missed), Number(check))
  const field = (key: string, label: string, hint: string, value: string, set: (v: string) => void, step: number) => (
    <label className="loss-field" htmlFor={`${id}-${key}`}>
      <span className="loss-label">{label}</span>
      <input id={`${id}-${key}`} type="number" inputMode="numeric" min={0} step={step} value={value}
        onChange={(e) => set(e.target.value)} />
      <small>{hint}</small>
    </label>
  )
  return (
    <section id="calculator" className="loss-calc" aria-labelledby={`${id}-title`}>
      <p className="tl-pill">Калькулятор</p>
      <h2 id={`${id}-title`}>Сколько стоят <span className="tl-grad">пустые кресла?</span></h2>
      <p className="crm-compare-lead">Впишите свои числа за обычную неделю. Каждая неявка и каждое сообщение без ответа — приём, который
        мог быть.</p>
      <div className="loss-grid">
        <div className="loss-fields">
          {field('noshows', 'Неявок в неделю', 'пациент записался и не пришёл', noShows, setNoShows, 1)}
          {field('missed', 'Обращений без ответа в неделю', 'звонки и сообщения вечером, ночью, в выходные', missed, setMissed, 1)}
          {field('check', 'Средний чек, сом', 'сколько обычно платит пациент за визит', check, setCheck, 100)}
        </div>
        <div className="loss-result" aria-live="polite">
          <span>Клиника недополучает примерно</span>
          <strong className="tl-grad num">{somNumber(month)} сом</strong>
          <span>в месяц, а за год — <b className="num">{somNumber(month * 12)} сом</b></span>
        </div>
      </div>
      <p className="hint">Грубая оценка: не каждый, кому не ответили, ушёл в другую клинику, и не каждую неявку можно спасти.
        Tish напоминает о приёме накануне и за пару часов и отвечает пациентам в Telegram в любое время — сколько из этих денег
        вернётся, зависит от клиники, процент обещать не будем.</p>
    </section>
  )
}
