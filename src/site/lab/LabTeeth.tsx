import { ToothArch } from '../../medical/ToothArch'
import { useMedia } from '../../lib/useMedia'
import type { LinkLang } from '../linkPage'
import { ARCH } from './labArch'
import { listText } from './labListTexts'
import { jawsOf, pickTeeth, shownTeeth } from './labTeethCodes'

/**
 * Зубы — на той же дуге, что у врача: нажали — отметился, номер сам попал в поле. С планшета челюсти рядом, на телефоне — по одной.
 * Мост одним движением отмечают мышью на компьютере: палец на телефоне и планшете листает страницу, а не зубы. Челюсть целиком —
 * словом: «верхняя челюсть».
 */
export function LabTeeth({ lang, value, onChange }: { lang: LinkLang; value: string; onChange: (value: string) => void }) {
  const tr = listText(lang)
  const both = useMedia('(min-width: 700px)')
  const mouse = useMedia('(min-width: 1000px)')
  const picked = shownTeeth(value)
  const { jaws, ...texts } = ARCH[lang]
  const arch = (jaw?: 'upper' | 'lower') => (
    <ToothArch key={jaw} jawLock={jaw} initialJaw={jawsOf(picked).length === 1 ? jawsOf(picked)[0] : 'upper'} picked={picked} multi swipe={mouse} texts={texts} jawLabels={jaws}
      info={(n) => ({ label: tr('tooth', { n }) })}
      onTap={(n) => onChange(pickTeeth(lang, value, [n], !picked.includes(n)))} onSweep={(teeth, add) => onChange(pickTeeth(lang, value, teeth, add))} />
  )
  return <div className="lab-teeth" role="group" aria-label={tr('chart')}>{both ? <>{arch('upper')}{arch('lower')}</> : arch()}</div>
}
