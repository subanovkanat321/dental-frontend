import { useState, type ReactNode } from 'react'

import type { Schemas } from '../../api/client'
import { EmptyState } from '../../layout/EmptyState'
import { isAssistant } from '../../lib/roles'
import { shortDate, somText } from '../../lib/time'
import { hasDiff, type Line, type PostedNotice, type Sheet } from './api'
import { TotalTiles } from './parts'
import { diffText, diffTone, ofPositions, scopeTitle } from './text'

type Me = Schemas['BookingViewsMe']

/** Сумма расхождения со знаком: «−1 200 сом» — недостача, «+300 сом» — излишек. */
const signedSom = (som: number) => `${som < 0 ? '−' : '+'}${somText(Math.abs(som))}`

/** Что случилось со строкой при проведении, если это не видно из чисел. */
function lineNote(l: Line, diff: number | null): string | null {
  if (l.gone) return 'Позиции уже не было на складе — без поправки'
  // Остаток не уходит ниже нуля: к проведению материала на складе было меньше, чем недостача
  if (diff && l.applied != null && l.applied !== diff) return `Остаток поправлен на ${diffText(l.applied, l.unit)}: к проведению на складе было меньше`
  return null
}

/**
 * Проведённая инвентаризация: что считали, кто и когда, итоги и строки — менять её уже нельзя (сервер не даст).
 *
 * @param notice 'posted' — только что провели сами; 'elsewhere' — провели с другого устройства, пока считали здесь
 */
export function StocktakeDoc({ sheet, me, back, notice }: { sheet: Sheet; me: Me; back: ReactNode; notice: PostedNotice }) {
  const { stocktake: s, lines } = sheet
  const t = s.totals
  const money = !isAssistant(me) && t.shortageSom != null
  // Сразу — то, ради чего открывают: расхождения; всё сошлось — весь лист
  const [only, setOnly] = useState(t.diffs > 0)
  const shown = only ? lines.filter(hasDiff) : lines
  const owner = s.owner === 'ALL' && Boolean(me.clinic?.separateSupplies)
  return (
    <section className="card-block stocktake" aria-label="Проведённая инвентаризация">
      <div className="stocktake-head">
        {back}
        <div className="stocktake-title">
          <h2>Инвентаризация № {s.id} · {scopeTitle(s)}</h2>
          <p className="hint small">
            Начата {shortDate(s.startedAt, true)} · {s.startedBy}
            {s.postedAt && <> · проведена {shortDate(s.postedAt, true)} · {s.postedBy}</>}
          </p>
        </div>
      </div>
      {notice && (
        <p className="stocktake-posted" role="status">
          {notice === 'posted'
            ? t.diffs ? `Инвентаризация проведена: остатки поправлены у ${t.diffs} ${ofPositions(t.diffs)}.` : 'Инвентаризация проведена: расхождений нет, остатки не менялись.'
            : 'Эту инвентаризацию уже провели с другого устройства — ниже её итог.'}
        </p>
      )}

      <TotalTiles totals={t} counted={t.counted} diffs={t.diffs} money={money} />
      {s.note && <p className="stocktake-comment"><span className="hint">Комментарий: </span>{s.note}</p>}
      {t.changed > 0 && (
        <p className="hint small stocktake-how">У {t.changed} {ofPositions(t.changed)} остаток менялся, пока шла инвентаризация: поправка
          по ним — «факт − учёт на начало» поверх остатка на момент проведения.</p>
      )}

      <div className="segments" role="group" aria-label="Какие позиции показать">
        <button type="button" aria-pressed={only} onClick={() => setOnly(true)}>С расхождением · {t.diffs}</button>
        <button type="button" aria-pressed={!only} onClick={() => setOnly(false)}>Все · {lines.length}</button>
      </div>
      {!shown.length ? <EmptyState compact title="Расхождений нет">Всё, что посчитали, сошлось с учётом.</EmptyState> : (
        <table className="table stocktake-doc" aria-label="Позиции инвентаризации">
          <thead>
            <tr><th>Позиция</th><th className="r">В учёте</th><th className="r">Факт</th><th className="r">Разница</th>{money && <th className="r">Сумма</th>}</tr>
          </thead>
          <tbody>
            {shown.map((l) => {
              const diff = l.actual != null && !l.gone ? l.actual - l.expected : null
              const note = lineNote(l, diff)
              return (
                <tr key={l.id}>
                  <td>
                    {l.name}{owner && <span className="hint small"> · {l.ownerName ?? 'общий'}</span>}
                    {note && <span className="hint small stocktake-doc-note">{note}</span>}
                  </td>
                  <td className="r nowrap num">{l.expected} {l.unit}</td>
                  <td className="r nowrap num">{l.actual != null ? `${l.actual} ${l.unit}` : <span className="hint">не считали</span>}</td>
                  <td className={`r nowrap num ${diffTone(diff)}`}>{diff != null ? diffText(diff, l.unit) : '—'}</td>
                  {money && <td className={`r nowrap num ${l.diffSom ? diffTone(l.diffSom) : 'hint'}`}>{l.diffSom ? signedSom(l.diffSom) : '—'}</td>}
                </tr>
              )
            })}
          </tbody>
        </table>
      )}
    </section>
  )
}
