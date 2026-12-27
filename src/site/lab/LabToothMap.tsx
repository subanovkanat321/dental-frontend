import { ToothArch } from '../../medical/ToothArch'
import type { LinkLang } from '../linkPage'
import { ARCH } from './labArch'
import { listText } from './labListTexts'
import { jawsOf } from './labTeethCodes'

/** Какие зубы в работе — на дуге: номера читают, а место видят. Только смотреть: челюсть, где работа, выбранные зубы — цветом. */
export function LabToothMap({ lang, teeth }: { lang: LinkLang; teeth: number[] }) {
  const { jaws, ...texts } = ARCH[lang]
  return (
    <div className="lab-toothmap" role="img" aria-label={`${listText(lang)('chart')}: ${teeth.join(', ')}`}>
      {jawsOf(teeth).map((jaw) => (
        <div key={jaw} inert>
          <ToothArch jawLock={jaw} picked={teeth} multi={false} texts={texts} jawLabels={jaws} onTap={() => {}} info={(n) => ({ label: String(n), disabled: !teeth.includes(n) })} />
        </div>
      ))}
    </div>
  )
}
