import { useId } from 'react'

import type { ImplantStage } from './api'
import { isUpper } from './text'

/** Высота рисунка и линия десны в его единицах. */
const W = 56
const H = 104
const GUM = 44

/** Полуширина тела импланта на высоте t (0 — платформа, 1 — кончик): прямо почти до середины, дальше сужается. */
const taper = (t: number) => (t < .35 ? 1 : 1 - .42 * ((t - .35) / .65) ** 1.4)

/** Контур винта: зубчики резьбы по бокам, скруглённый кончик. */
function screwPath(half: number, top: number, length: number): string {
  const x = W / 2
  const turns = Math.max(4, Math.round(length / 5.2))
  const step = length / (turns + .7)
  const right: string[] = []
  const left: string[] = []
  for (let i = 0; i <= turns; i++) {
    const y = top + step * i
    const inner = half * taper((y - top) / length)
    const outer = half * taper((y + step * .45 - top) / length) + 1.7
    right.push(`L${x + inner} ${y}`)
    left.unshift(`L${x - inner} ${y}`)
    if (i < turns) {
      right.push(`L${x + outer} ${y + step * .42}`, `L${x + outer} ${y + step * .58}`)
      left.unshift(`L${x - outer} ${y + step * .58}`, `L${x - outer} ${y + step * .42}`)
    }
  }
  const end = top + length
  const tip = half * taper(1)
  return `M${x - half} ${top}L${x + half} ${top}${right.slice(1).join('')}Q${x + tip * .9} ${end} ${x} ${end}Q${x - tip * .9} ${end} ${left[0]!.slice(1)}${left.slice(1).join('')}Z`
}

/** Линии резьбы поперёк тела — слегка наклонные, как у настоящего винта. */
function threads(half: number, top: number, length: number): string {
  const x = W / 2
  const turns = Math.max(4, Math.round(length / 5.2))
  const step = length / (turns + .7)
  return Array.from({ length: turns }, (_, i) => {
    const y = top + step * (i + .5)
    const r = half * taper((y - top) / length) + 1.4
    return `M${x - r} ${y + 1.2}Q${x} ${y + 2.6} ${x + r} ${y - 1.2}`
  }).join('')
}

/** Коронка по месту зуба: резец — лопаткой, клык — с остриём, премоляр и моляр — с буграми и шире. */
function crownPath(tooth: number): string {
  const n = tooth % 10
  const x = W / 2
  if (n <= 2) return `M${x - 7} 36C${x - 10} 28 ${x - 11.5} 16 ${x - 10.5} 9C${x - 10} 6 ${x + 10} 6 ${x + 10.5} 9C${x + 11.5} 16 ${x + 10} 28 ${x + 7} 36Q${x} 40 ${x - 7} 36Z`
  if (n === 3) return `M${x - 7} 36C${x - 11} 28 ${x - 12} 18 ${x - 9.5} 13L${x} 5L${x + 9.5} 13C${x + 12} 18 ${x + 11} 28 ${x + 7} 36Q${x} 40 ${x - 7} 36Z`
  if (n <= 5) return `M${x - 7} 36C${x - 13} 31 ${x - 14.5} 21 ${x - 12} 13C${x - 10} 7 ${x - 4} 8 ${x} 13C${x + 4} 8 ${x + 10} 7 ${x + 12} 13C${x + 14.5} 21 ${x + 13} 31 ${x + 7} 36Q${x} 40 ${x - 7} 36Z`
  return `M${x - 8} 36C${x - 17} 32 ${x - 20} 22 ${x - 17} 13C${x - 15} 7 ${x - 9} 8 ${x - 6} 12Q${x} 8 ${x + 6} 12C${x + 9} 8 ${x + 15} 7 ${x + 17} 13C${x + 20} 22 ${x + 17} 32 ${x + 8} 36Q${x} 40 ${x - 8} 36Z`
}

/**
 * Рисунок импланта на своём этапе: винт в кости → винт с формирователем → с коронкой; снятый — пунктиром. Ширина и длина винта —
 * по размеру (Ø 3,3 × 8 и Ø 5 × 13 видно на глаз), коронка — по номеру зуба, на верхней челюсти рисунок перевёрнут.
 */
export function ImplantArt({ tooth, stage, diameterMm, lengthMm, className }: {
  tooth: number
  stage: ImplantStage
  diameterMm?: number | null
  lengthMm?: number | null
  className?: string
}) {
  const id = useId()
  const x = W / 2
  const half = 3.4 + Math.max(2.5, Math.min(6.5, diameterMm ?? 4.2)) * 1.05
  const length = Math.max(28, Math.min(56, 8 + (lengthMm ?? 10) * 3.4))
  const top = GUM + 2
  const removed = stage === 'REMOVED'
  const metal = `url(#${id}-metal)`
  return (
    <svg className={['implant-art', className].filter(Boolean).join(' ')} data-stage={stage} viewBox={`0 0 ${W} ${H}`} aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={`${id}-metal`} x1="0" x2="1" y1="0" y2="0">
          <stop offset="0" stopColor="#7E93A6" /><stop offset=".28" stopColor="#E9F0F5" /><stop offset=".55" stopColor="#B4C4D0" /><stop offset="1" stopColor="#6C8296" />
        </linearGradient>
        <linearGradient id={`${id}-crown`} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#FFFFFF" /><stop offset=".6" stopColor="#F8F1E3" /><stop offset="1" stopColor="#E9D9BC" />
        </linearGradient>
        <linearGradient id={`${id}-gum`} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#F2A9B6" /><stop offset="1" stopColor="#F2A9B6" stopOpacity="0" />
        </linearGradient>
      </defs>
      <g transform={isUpper(tooth) ? `matrix(1 0 0 -1 0 ${H})` : undefined}>
        <path className="implant-art-gum" d={`M0 ${GUM + 1}Q${x / 2} ${GUM - 5} ${x} ${GUM}T${W} ${GUM + 1}V${GUM + 20}H0Z`} fill={`url(#${id}-gum)`} />
        {removed ? (
          <path className="implant-art-gone" d={screwPath(half, top, length)} fill="none" />
        ) : (
          <>
            <path d={screwPath(half, top, length)} fill={metal} stroke="#5E7487" strokeWidth=".7" strokeLinejoin="round" />
            <path d={threads(half, top, length)} fill="none" stroke="#5E7487" strokeWidth=".8" strokeOpacity=".65" />
            {stage === 'PLACED' && <rect x={x - half * .82} y={top - 3} width={half * 1.64} height="3.4" rx="1.5" fill={metal} stroke="#5E7487" strokeWidth=".6" />}
            {stage === 'OPENED' && (
              <path d={`M${x - half * .8} ${top}L${x - half * 1.05} ${top - 11}Q${x - half * 1.05} ${top - 15} ${x} ${top - 15}T${x + half * 1.05} ${top - 11}L${x + half * .8} ${top}Z`}
                fill={metal} stroke="#5E7487" strokeWidth=".7" />
            )}
            {stage === 'CROWNED' && (
              <>
                <path d={`M${x - half * .8} ${top}L${x - half * .62} ${top - 14}H${x + half * .62}L${x + half * .8} ${top}Z`} fill={metal} stroke="#5E7487" strokeWidth=".6" />
                <path d={crownPath(tooth)} fill={`url(#${id}-crown)`} stroke="#CDB98F" strokeWidth=".8" transform="translate(0 4)" />
              </>
            )}
          </>
        )}
      </g>
    </svg>
  )
}
