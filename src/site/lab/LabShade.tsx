import type { CSSProperties, ReactNode } from 'react'

import type { LinkLang } from '../linkPage'
import { SHADES } from './labShades'

/** Пластмасса пластинок. Слова — как в наряде клиники (src/lab/ortho.ts). */
const PLASTICS: Record<LinkLang, [string, string][]> = {
  ru: [['розовый', '#F6B4C3'], ['прозрачный', '#EEF4F5'], ['голубой', '#A9D5F0'], ['зелёный', '#A6DDB0'], ['с блёстками', '#E6CFF1']],
  ky: [['кызгылт', '#F6B4C3'], ['тунук', '#EEF4F5'], ['көгүлтүр', '#A9D5F0'], ['жашыл', '#A6DDB0'], ['жылтырак', '#E6CFF1']],
}

/** Цвет: поле и шкала одной строкой — нажали плашку, вписался. Своё («A2/A3», 3D-Master) — в поле. plastic — цвета пластмассы вместо VITA. */
export function LabShade({ lang, label, value, plastic = false, onChange, children }: { lang: LinkLang; label: string; value: string; plastic?: boolean; onChange: (value: string) => void; children: ReactNode }) {
  const now = value.trim().toUpperCase()
  return (
    <div className="lab-shade">
      {children}
      <div className={plastic ? 'lab-shade-row is-plastic' : 'lab-shade-row'} role="group" aria-label={label}>
        {(plastic ? PLASTICS[lang] : SHADES).map(([name, color]) => (
          <button key={name} type="button" aria-pressed={now === name.toUpperCase()} style={{ '--shade': color } as CSSProperties} onClick={() => onChange(now === name.toUpperCase() ? '' : name)}>{name}</button>
        ))}
      </div>
    </div>
  )
}
