import { COMPARE, COMPARE_COLUMNS, NOT_YET, type Mark } from './crmCompare'

const MARK_TEXT: Record<Mark, string> = { yes: 'Да', part: 'Отчасти', no: 'Нет' }

/**
 * Таблица «Tish — тетрадь и Excel — типичная программа записи» из {@link COMPARE}: одна правда на /crm#compare и /compare
 * (2026-12-17). Отметка читается словами (role="img"), на телефоне строка — карточкой (crm.css).
 */
export function CompareTable() {
  return (
    <table className="crm-compare-table">
      <thead><tr><td /><th scope="col" className="tish">{COMPARE_COLUMNS[0]}</th><th scope="col">{COMPARE_COLUMNS[1]}</th><th scope="col">{COMPARE_COLUMNS[2]}</th></tr></thead>
      <tbody>
        {COMPARE.map(([title, ...cells]) => (
          <tr key={title}>
            <th scope="row">{title}</th>
            {cells.map(([mark, text], i) => (
              <td key={COMPARE_COLUMNS[i]} className={i === 0 ? 'tish' : undefined} data-col={COMPARE_COLUMNS[i]}>
                <span className={`mark ${mark}`} role="img" aria-label={MARK_TEXT[mark]}>{mark === 'yes' ? '✓' : mark === 'no' ? '✕' : '~'}</span>
                <span>{text}</span>
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

/** «Чего в Tish пока нет» — список {@link NOT_YET}, тот же на /crm и /compare. */
export function NotYetList() {
  return <ul>{NOT_YET.map(([ico, text]) => <li key={text}><span className="ico" aria-hidden="true">{ico}</span><span>{text}</span></li>)}</ul>
}
