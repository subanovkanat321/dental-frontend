import type { LinkLang } from '../linkPage'
import { listText } from './labListTexts'
import { LOWER_LEFT, LOWER_RIGHT, UPPER_LEFT, UPPER_RIGHT } from './labTeethCodes'

/** Какие зубы в работе — схемой: номера читают, а место видят. Только смотреть; выбирают в форме (LabTeeth). */
export function LabToothMap({ lang, teeth }: { lang: LinkLang; teeth: number[] }) {
  const row = (codes: number[]) => codes.map((n) => <span key={n} className={teeth.includes(n) ? 'is-on' : undefined}>{n}</span>)
  return (
    <div className="lab-toothmap" role="img" aria-label={`${listText(lang)('chart')}: ${teeth.join(', ')}`}>
      <div>{row(UPPER_RIGHT)}</div><div>{row(UPPER_LEFT)}</div><div>{row(LOWER_RIGHT)}</div><div>{row(LOWER_LEFT)}</div>
    </div>
  )
}
