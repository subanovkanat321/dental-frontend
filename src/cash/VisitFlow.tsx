import './charts.css'

import { layoutFlow, type FlowCounts } from './visitFlowMath'

/**
 * «Путь записи» — схема потоков: сколько записей дошло до кресла и чем кончилась оплата. Ширина ленты — число
 * приёмов, поэтому видно, где клиника теряет больше всего. Ленты — SVG, растянутый на ширину карточки; столбики и
 * подписи — обычная вёрстка: текст не растягивается и читается на телефоне. Все числа написаны рядом, наведение
 * ничего не прячет; для экранного диктора — одна фраза.
 */
export function VisitFlow({ counts }: { counts: FlowCounts }) {
  const { height, nodes, bands, text } = layoutFlow(counts)
  return (
    <div className="flow" role="img" aria-label={`Путь записи: ${text}`} style={{ height }}>
      <svg viewBox={`0 0 100 ${height}`} preserveAspectRatio="none" aria-hidden="true">
        {bands.map((b) => <path key={b.key} className="flow-band" d={b.path} fill={b.color}><title>{b.title}</title></path>)}
      </svg>
      {nodes.map((n) => {
        const last = n.column === 2
        const x = [0, 42, 100][n.column]!
        return (
          <div key={n.key} aria-hidden="true">
            <span className="flow-node" style={{ background: n.color, top: n.top, height: n.height, ...(last ? { right: 0 } : { left: `${x}%` }) }} />
            <span className={last ? 'flow-text end' : 'flow-text'}
              style={{ top: n.textTop, height: n.textHeight, ...(last ? { right: 16 } : { left: `calc(${x}% + 16px)` }) }}>
              <b className="num">{n.value}</b>{n.name}
            </span>
          </div>
        )
      })}
    </div>
  )
}
