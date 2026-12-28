import type { CSSProperties, ReactNode } from 'react'

import type { LinkLang } from '../linkPage'

/** Шкала VITA и отбеленные. Цвет плашки — ориентир глазу, как на бумажной шкале, а не замер: экраны показывают по-разному. */
const SHADES: [string, string][] = [
  ['A1', '#F2E7D0'], ['A2', '#EBDBBB'], ['A3', '#E2CCA2'], ['A3.5', '#D8BB89'], ['A4', '#C9A671'],
  ['B1', '#F3EBD5'], ['B2', '#ECDFBB'], ['B3', '#DFC795'], ['B4', '#D5B87C'],
  ['C1', '#E4DAC4'], ['C2', '#D7C8AA'], ['C3', '#C8B693'], ['C4', '#B59F79'],
  ['D2', '#E5D6BB'], ['D3', '#DBC6A4'], ['D4', '#D2BD93'],
  ['BL1', '#FAF8F2'], ['BL2', '#F7F3E9'], ['BL3', '#F4EEE0'], ['BL4', '#F0E8D7'],
]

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
