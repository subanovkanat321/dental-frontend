import type { CSSProperties } from 'react'

import type { Lang } from './content'

const FILES = import.meta.glob<string>('../assets/teeth/[ul][1-8].webp', { eager: true, import: 'default' })

/** Сколько пустого места в картинке за жевательным краем, доля высоты: по нему зубы встают на одну линию, как во рту. */
const EDGE = {
  u: [.016, .063, .035, .083, .102, .125, .139, .16],
  l: [.076, .063, .023, .083, .104, .125, .146, .16],
}

/** Верхний ряд FDI (справа у пациента — слева на экране) и нижний — как в зубной формуле. */
const UPPER_ROW = [18, 17, 16, 15, 14, 13, 12, 11, 21, 22, 23, 24, 25, 26, 27, 28]
const LOWER_ROW = [48, 47, 46, 45, 44, 43, 42, 41, 31, 32, 33, 34, 35, 36, 37, 38]

/** Подписи челюстей над формулой (ru/ky). */
const JAWS: Record<Lang, [string, string]> = { ru: ['Верхняя челюсть', 'Нижняя челюсть'], ky: ['Үстүңкү жаак', 'Астыңкы жаак'] }

/**
 * «Зуб по номеру» под челюстью: зубная формула настоящими зубами — у каждого места своя форма (владелец, 2026-12-28).
 * Верх 18…11 | 21…28, низ 48…41 | 31…38. Половины — группами по 8: на телефоне каждая своей строкой. Картинки нарисованы
 * для правой стороны пациента, левая — зеркало. Не загрузились — остаётся номер, кнопка работает.
 */
export function FdiPicker({ lang, value, onPick }: { lang: Lang; value: number | null; onPick: (code: number) => void }) {
  return (
    <div className="atlas-fdi">
      {[UPPER_ROW, LOWER_ROW].map((row, r) => (
        <div key={r} className={r ? 'atlas-fdi-row lower' : 'atlas-fdi-row upper'} role="group" aria-label={JAWS[lang][r]}>
          <span className="atlas-fdi-jaw" aria-hidden="true">{JAWS[lang][r]}</span>
          {[row.slice(0, 8), row.slice(8)].map((half, h) => (
            <div key={h} className={h === 1 ? 'atlas-fdi-half mid' : 'atlas-fdi-half'}>
              {half.map((code) => (
                <button key={code} type="button" className={value === code ? 'active' : undefined} aria-pressed={value === code} onClick={() => onPick(code)}>
                  <span className="atlas-fdi-tooth" aria-hidden="true">
                    <img src={FILES[`../assets/teeth/${r ? 'l' : 'u'}${code % 10}.webp`]} alt="" draggable={false} className={h ? 'mirror' : undefined}
                      style={{ '--edge': EDGE[r ? 'l' : 'u'][code % 10 - 1] } as CSSProperties}
                      onError={(e) => { e.currentTarget.hidden = true }} />
                  </span>
                  <span className="atlas-fdi-no">{code}</span>
                </button>
              ))}
            </div>
          ))}
        </div>
      ))}
    </div>
  )
}
