import type { CSSProperties } from 'react'

import { toothImage } from '../lib/toothImages'
import type { Lang } from './content'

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
                    <img src={toothImage(code).src} alt="" draggable={false} className={h ? 'mirror' : undefined}
                      style={{ '--edge': toothImage(code).edge } as CSSProperties}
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
