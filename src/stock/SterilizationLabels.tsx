import { useState } from 'react'

import { useMe } from '../api/me'
import type { Schemas } from '../api/client'
import { docDate } from '../print/paper'
import { PrintSheet } from '../print/PrintSheet'
import { plural } from '../lib/plural'
import { timeOf } from '../lib/time'
import './sterilizationLabels.css'

type Cycle = Schemas['SterilizationLogCycle']

const DAY_MS = 86_400_000
const KEY = 'tish.sterilization.shelfDays'
/** Быстрый выбор срока хранения, суток; свой срок — в поле. Срок зависит от упаковки и вашей инструкции: Tish сроков не решает. */
const SHELF_CHIPS = [3, 20, 30, 180]

function savedDays(): number {
  try {
    const n = Number(localStorage.getItem(KEY))
    return n >= 1 && n <= 365 ? n : 3
  } catch {
    return 3
  }
}

/**
 * Наклейки после стерилизации (2026-12-22, идея владельца): на упаковку с набором клеят подпись «что, когда, до какого
 * числа годен». Лист — копии одной наклейки: клиника, набор, дата и время цикла, «Годен до» (цикл + срок хранения),
 * автоклав, режим и номер цикла. «Годен до» считает программа от срока в сутках: срок выбирает сотрудник по упаковке
 * (инструкция клиники), мы его не подсказываем как норму. Два размера: сетка на листе A4 (наклейки 70 × 37 мм, 3 × 8)
 * и рулон 58 × 40 мм (термопринтер этикеток). Персональных данных нет.
 */
export function SterilizationLabels({ cycle, onClose }: { cycle: Cycle, onClose: () => void }) {
  const me = useMe()
  const clinic = me.data?.clinic
  const clinicName = clinic?.brandName || clinic?.name || ''
  const [days, setDays] = useState(savedDays)
  const [copies, setCopies] = useState(6)
  const [size, setSize] = useState<'a4' | 'roll'>('a4')
  const until = new Date(new Date(cycle.doneAt).getTime() + days * DAY_MS).toISOString()
  const pick = (n: number) => {
    setDays(n)
    try { localStorage.setItem(KEY, String(n)) } catch { /* без памяти — не страшно */ }
  }
  const regime = [cycle.device, cycle.temperatureC ? `${cycle.temperatureC} °C` : null, cycle.minutes ? `${cycle.minutes} мин` : null].filter(Boolean).join(' · ')
  const count = size === 'roll' ? Math.min(copies, 50) : Math.min(copies, 24)
  return (
    <PrintSheet title="Наклейки после стерилизации" onClose={onClose} bare
      tools={(
        <div className="steril-label-tools">
          <div className="segments" role="group" aria-label="Размер наклейки">
            <button type="button" aria-pressed={size === 'a4'} onClick={() => setSize('a4')}>Лист A4 · 70×37 мм</button>
            <button type="button" aria-pressed={size === 'roll'} onClick={() => setSize('roll')}>Рулон 58×40 мм</button>
          </div>
          <label>Копий
            <input inputMode="numeric" value={copies} aria-label="Копий" onChange={(e) => setCopies(Math.max(1, Number(e.target.value.replace(/\D/g, '').slice(0, 2)) || 1))} />
          </label>
          <div className="steril-label-days" role="group" aria-label="Срок хранения">
            <span>Годен, суток:</span>
            {SHELF_CHIPS.map((n) => <button key={n} type="button" className="chip" aria-pressed={days === n} onClick={() => pick(n)}>{n}</button>)}
            <input inputMode="numeric" value={days} aria-label="Свой срок, суток"
              onChange={(e) => pick(Math.min(365, Math.max(1, Number(e.target.value.replace(/\D/g, '').slice(0, 3)) || 1)))} />
          </div>
          <p className="hint small">Срок — по вашей инструкции для этой упаковки. {size === 'a4' ? 'Ячейки на листе A4 — 3 в ширину, 8 в высоту.' : 'В окне печати выберите принтер этикеток и бумагу 58×40 мм.'}</p>
        </div>
      )}>
      {() => (
        <>
          <style>{size === 'roll' ? '@media print { @page { size: 58mm 40mm; margin: 0 } }' : '@media print { @page { size: A4; margin: 10mm 0 } }'}</style>
          <div className={`steril-labels ${size}`}>
            {Array.from({ length: count }, (_, i) => (
              <div key={i} className="steril-label">
                {clinicName && <small className="label-clinic">{clinicName}</small>}
                <b className="kit">{cycle.kit}</b>
                <span>Стерилизовано: {docDate(cycle.doneAt)} {timeOf(cycle.doneAt)}</span>
                <strong className="until">Годен до: {docDate(until)}</strong>
                <small>{regime}{regime ? ' · ' : ''}цикл № {cycle.id}</small>
              </div>
            ))}
          </div>
          {count > 1 && <p className="steril-labels-note hint">Напечатается {count} {plural(count, 'такая наклейка', 'такие наклейки', 'таких наклеек')}{size === 'a4' ? ' на листе A4' : ''}.</p>}
        </>
      )}
    </PrintSheet>
  )
}
