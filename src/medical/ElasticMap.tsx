import type { KeyboardEvent } from 'react'

import { ordered, isUpper, type Hooks, type HookSide } from './elasticHooks'
import './elasticMap.css'

const FILES = import.meta.glob<string>('../assets/teeth/[ul][1-7].webp', { eager: true, import: 'default' })

const CELL = 44
const HEIGHT = 128
const UPPER_EDGE = 92
const LOWER_EDGE = 100
/** Пустое место в картинке за жевательным краем, доля высоты (как в atlas/FdiPicker). */
const EDGE = { u: [.016, .063, .035, .083, .102, .125, .139], l: [.076, .063, .023, .083, .104, .125, .146] }

const TEXT = {
  ru: { RIGHT: 'Справа', LEFT: 'Слева', tooth: 'Зуб', up: 'верхний', down: 'нижний', nth: (n: number) => `${n}-й` },
  ky: { RIGHT: 'Оң жак', LEFT: 'Сол жак', tooth: 'Тиш', up: 'үстүнкү', down: 'астыңкы', nth: (n: number) => `${n}-тиш` },
}

/**
 * За какие зубы цеплять резинки: зубы стороны сбоку, на них замочки, резинка — линией. Врач нажимает зубы (`onToggle`),
 * пациенту (`mirror`) стороны нарисованы, как он видит себя в зеркале.
 */
export function ElasticMap({ hooks, onToggle, mirror = false, lang = 'ru' }: {
  hooks: Hooks; onToggle?: (tooth: number) => void; mirror?: boolean; lang?: 'ru' | 'ky'
}) {
  const t = TEXT[lang]
  const sides = (mirror ? ['LEFT', 'RIGHT'] : ['RIGHT', 'LEFT']) as HookSide[]
  return (
    <div className="elastic-map">
      {sides.filter((s) => onToggle || hooks[s].length > 1).map((s) => {
        // Середина рта у правой стороны справа (вид врача); в зеркале наоборот
        const middleRight = (s === 'RIGHT') !== mirror
        const x = (n: number) => (middleRight ? 7 - n : n - 1) * CELL + CELL / 2
        const at = (tooth: number) => ({ x: x(tooth % 10), y: isUpper(tooth) ? UPPER_EDGE - 28 : LOWER_EDGE + 26 })
        const chain = ordered(hooks[s])
        const words = chain.map((tooth) => `${isUpper(tooth) ? t.up : t.down} ${t.nth(tooth % 10)}`).join(' → ')
        const draw = (n: number, upper: boolean) => {
          const tooth = (s === 'RIGHT' ? (upper ? 1 : 4) : upper ? 2 : 3) * 10 + n
          const p = at(tooth)
          const jaw = upper ? 'u' : 'l'
          const gap = EDGE[jaw][n - 1]! * HEIGHT
          const on = chain.includes(tooth)
          const press = onToggle && {
            role: 'button', tabIndex: 0, 'aria-pressed': on, 'aria-label': `${t.tooth} ${tooth}`,
            onClick: () => onToggle(tooth),
            onKeyDown: (e: KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onToggle(tooth) } },
          }
          return (
            <g key={tooth} className={on ? 'is-on' : undefined} {...press}>
              <rect className="elastic-hit" x={p.x - CELL / 2} y={upper ? 0 : LOWER_EDGE - 4} width={CELL} height="96" />
              <image href={FILES[`../assets/teeth/${jaw}${n}.webp`]} width={CELL + 8} height={HEIGHT} preserveAspectRatio={upper ? 'xMidYMax meet' : 'xMidYMin meet'}
                x={-(CELL + 8) / 2} y={upper ? UPPER_EDGE + gap - HEIGHT : LOWER_EDGE - gap} transform={`translate(${p.x} 0)${middleRight ? '' : ' scale(-1 1)'}`} />
              <rect className="elastic-lock" x={p.x - 6} y={p.y - 6} width="12" height="12" rx="3" />
            </g>
          )
        }
        const points = chain.map((tooth) => { const p = at(tooth); return `${p.x},${p.y}` }).join(' ')
        return (
          <figure key={s}>
            <svg viewBox={`0 0 ${CELL * 7} 192`} role={onToggle ? 'group' : 'img'} aria-label={`${t[s]}: ${words}`}>
              {[1, 2, 3, 4, 5, 6, 7].flatMap((n) => [draw(n, true), draw(n, false)])}
              {chain.length > 1 && <polygon className="elastic-band" points={points} />}
            </svg>
            <figcaption><b>{t[s]}</b>{chain.length > 1 ? `: ${onToggle ? chain.join(' → ') : words}` : ''}</figcaption>
          </figure>
        )
      })}
    </div>
  )
}
