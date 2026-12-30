import type { ReactNode } from 'react'

import type { Lang } from './catalog'

export type Mishap = 'file' | 'hole' | 'old' | 'sore'

const TITLE: Record<Mishap, Record<Lang, string>> = {
  file: { ru: 'Кончик тонкого инструмента остался в канале зуба', ky: 'Ичке аспаптын учу тиштин каналында калды' },
  hole: { ru: 'Маленькое отверстие в стенке корня', ky: 'Тамырдын дубалындагы кичине тешик' },
  old: { ru: 'Старая пломба в канале не доходит до кончика корня, у корня воспаление', ky: 'Каналдагы эски пломба тамырдын учуна жетпейт, тамырдын жанында сезгенүү' },
  sore: { ru: 'Каналы запломбированы, ткани вокруг корня раздражены и заживают', ky: 'Каналдар пломбаланган, тамырдын айланасындагы ткандар дүүлүккөн жана айыгууда' },
}
const LABEL: Record<Mishap, Record<Lang, string>> = {
  file: { ru: 'кончик инструмента', ky: 'аспаптын учу' },
  hole: { ru: 'отверстие', ky: 'тешик' },
  old: { ru: 'воспаление', ky: 'сезгенүү' },
  sore: { ru: 'заживает', ky: 'айыгууда' },
}

/** Однокорневой зуб в разрезе: где именно то, о чём говорит врач. Схема, не снимок пациента. */
export function MishapArt({ mark, lang }: { mark: Mishap; lang: Lang }): ReactNode {
  const filled = mark === 'old' || mark === 'sore'
  // Куда ведёт выноска
  const at = { file: [160, 262], hole: [181, 205], old: [160, 326], sore: [160, 326] }[mark] as [number, number]
  return (
    <svg viewBox="-30 0 380 380" role="img" aria-label={TITLE[mark][lang]} xmlns="http://www.w3.org/2000/svg">
      <path d="M-20 150 Q70 128 160 140 Q250 128 340 150 V365 H-20Z" fill="#f0e2c4" />
      <path d="M-20 150 Q70 118 118 128 L126 160 Q50 150 -20 176Z M340 150 Q250 118 202 128 L194 160 Q270 150 340 176Z" fill="#e58a98" />
      {(mark === 'old' || mark === 'sore') && <circle cx="160" cy="326" r={mark === 'old' ? 27 : 18} fill={mark === 'old' ? '#c9515f' : '#eda9a0'} opacity=".85" />}
      <path d="M112 130 Q100 70 122 40 Q140 26 160 38 Q180 26 198 40 Q220 70 208 130 Q200 250 166 322 Q160 330 154 322 Q120 250 112 130Z" fill="#fffaf0" stroke="#c8b994" strokeWidth="2" />
      <path d="M140 84 Q160 72 180 84 L172 150 L163 312 H157 L148 150Z" fill={filled ? '#f3d9d9' : '#f6c9cd'} />
      {mark === 'old' && <path d="M146 90 H174 L169 150 L164 238 H156 L151 150Z" fill="#b98a7d" />}
      {mark === 'sore' && <path d="M146 90 H174 L169 150 L162 308 H158 L151 150Z" fill="#d98f86" />}
      {mark === 'file' && <path d="M157.5 240 L162.5 240 L161 286 L159.5 286Z" fill="#46566b" stroke="#2f3b4b" strokeWidth="1.5" />}
      {mark === 'hole' && <path d="M166 200 L200 192 L200 212 L166 210Z" fill="#c9515f" />}
      <path d={`M${at[0] + 14} ${at[1]} H336`} stroke="#3d5a63" strokeWidth="1.5" />
      <circle cx={at[0]} cy={at[1]} r="13" fill="none" stroke="#0f8a9d" strokeWidth="2.5" />
      <text x="336" y={at[1] - 8} fontSize="14" fill="#22383f" textAnchor="end">{LABEL[mark][lang]}</text>
    </svg>
  )
}
