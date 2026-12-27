import type { CSSProperties, ReactNode } from 'react'

/** Шкала VITA и отбеленные. Цвет плашки — ориентир глазу, как на бумажной шкале, а не замер: экраны показывают по-разному. */
const SHADES: [string, string][] = [
  ['A1', '#F2E7D0'], ['A2', '#EBDBBB'], ['A3', '#E2CCA2'], ['A3.5', '#D8BB89'], ['A4', '#C9A671'],
  ['B1', '#F3EBD5'], ['B2', '#ECDFBB'], ['B3', '#DFC795'], ['B4', '#D5B87C'],
  ['C1', '#E4DAC4'], ['C2', '#D7C8AA'], ['C3', '#C8B693'], ['C4', '#B59F79'],
  ['D2', '#E5D6BB'], ['D3', '#DBC6A4'], ['D4', '#D2BD93'],
  ['BL1', '#FAF8F2'], ['BL2', '#F7F3E9'], ['BL3', '#F4EEE0'], ['BL4', '#F0E8D7'],
]

/** Цвет: поле и шкала одной строкой — нажали плашку, вписался. Своё («A2/A3», 3D-Master) — в поле. */
export function LabShade({ label, value, onChange, children }: { label: string; value: string; onChange: (value: string) => void; children: ReactNode }) {
  const now = value.trim().toUpperCase()
  return (
    <div className="lab-shade">
      {children}
      <div className="lab-shade-row" role="group" aria-label={label}>
        {SHADES.map(([name, color]) => (
          <button key={name} type="button" aria-pressed={now === name} style={{ '--shade': color } as CSSProperties} onClick={() => onChange(now === name ? '' : name)}>{name}</button>
        ))}
      </div>
    </div>
  )
}
