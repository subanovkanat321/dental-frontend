import type { ReactNode } from 'react'

import { doctorArt, type ArtDoctor, type ArtHair } from './doctorArt'

/**
 * Рисунок врача без фото: мягкий портрет по плечи в белом халате, под халатом — форма цвета сайта клиники (var(--accent):
 * бирюзовый, синий или детский). Явно рисунок, а не фото — пациент не примет его за настоящего человека. Вариант (причёска,
 * цвет кожи и волос) — doctorArt: по врачу, всегда один и тот же. Для экранного диктора скрыт: имя врача — рядом текстом.
 */
const SKIN = ['#F6D2B8', '#E9B894', '#C98F6B'] as const
const SKIN_SHADE = ['#E8BC9E', '#D9A27C', '#B47A57'] as const
const HAIR = ['#2B2220', '#4A3328', '#1C1A1A', '#7A5A44'] as const

export function DoctorArt({ doc, className }: { doc: ArtDoctor; className?: string }) {
  const spec = doctorArt(doc)
  const skin = SKIN[spec.skin]!
  const shade = SKIN_SHADE[spec.skin]!
  const hair = spec.hair === 'glasses' ? '#8C9296' : HAIR[spec.hairColor]!
  const scarf = spec.hair === 'scarf'
  return (
    <svg className={`doctor-art${className ? ` ${className}` : ''}`} viewBox="-50 40 300 160" preserveAspectRatio="xMidYMax slice" aria-hidden="true"
      focusable="false" data-gender={spec.gender} data-hair={spec.hair} data-skin={spec.skin}>
      <rect x="-100" width="400" height="200" style={{ fill: 'var(--accent-soft)' }} />
      <circle cx="100" cy="96" r="70" fill="#fff" opacity=".45" />
      <circle cx="172" cy="64" r="10" style={{ fill: 'var(--accent)' }} opacity=".14" />
      <circle cx="30" cy="80" r="6" style={{ fill: 'var(--accent)' }} opacity=".18" />
      {behind(spec.hair, hair)}
      {/* шея и халат */}
      {!scarf && <rect x="89" y="124" width="22" height="34" rx="9" fill={shade} />}
      <path d="M24 200 C28 166 58 148 100 148 C142 148 172 166 176 200 Z" fill="#fff" />
      <path d="M24 200 C28 166 58 148 100 148 C142 148 172 166 176 200" fill="none" stroke="#0F2A30" strokeOpacity=".08" strokeWidth="2" />
      <path d="M82 150 L100 186 L118 150 C112 148 106 147 100 147 C94 147 88 148 82 150 Z" style={{ fill: 'var(--accent)' }} />
      <path d="M82 150 L96 200 M118 150 L104 200" stroke="#DCE4E5" strokeWidth="3" fill="none" strokeLinecap="round" />
      <rect x="128" y="172" width="22" height="5" rx="2.5" style={{ fill: 'var(--accent)' }} opacity=".55" />
      {/* стетоскоп */}
      <path d="M72 156 C70 176 80 186 92 188" fill="none" stroke="#5B6B70" strokeWidth="3" strokeLinecap="round" />
      <circle cx="94" cy="188" r="4.5" fill="#5B6B70" />
      {scarf ? (
        <>
          <path d="M64 112 C64 76 80 64 100 64 C120 64 136 76 136 112 C136 140 124 156 100 160 C76 156 64 140 64 112 Z" style={{ fill: 'var(--accent-ink)' }} />
          <path d="M64 112 C64 76 80 64 100 64 C120 64 136 76 136 112" fill="none" stroke="#fff" strokeOpacity=".18" strokeWidth="3" />
          <ellipse cx="100" cy="108" rx="23" ry="28" fill={skin} />
        </>
      ) : (
        <>
          <circle cx="71" cy="108" r="6" fill={shade} />
          <circle cx="129" cy="108" r="6" fill={shade} />
          <ellipse cx="100" cy="104" rx="29" ry="33" fill={skin} />
        </>
      )}
      {/* лицо — точки глаз, улыбка и румянец: рисунок, а не портрет */}
      <circle cx="90" cy="108" r="2.8" fill="#2B3A3E" />
      <circle cx="110" cy="108" r="2.8" fill="#2B3A3E" />
      <path d="M92 120 Q100 126 108 120" fill="none" stroke="#2B3A3E" strokeWidth="2.4" strokeLinecap="round" />
      <circle cx="84" cy="117" r="4.5" fill="#F08F86" opacity=".28" />
      <circle cx="116" cy="117" r="4.5" fill="#F08F86" opacity=".28" />
      {front(spec.hair, hair)}
    </svg>
  )
}

/** Волосы за головой (длинные, каре, пучок). */
function behind(style: ArtHair, c: string): ReactNode {
  if (style === 'long') return <path d="M68 104 C66 70 84 62 100 62 C116 62 134 70 132 104 L138 156 C122 162 78 162 62 156 Z" fill={c} />
  if (style === 'bob') return <path d="M66 106 C64 72 82 62 100 62 C118 62 136 72 134 106 L136 130 C122 136 78 136 64 130 Z" fill={c} />
  if (style === 'bun') return <circle cx="100" cy="64" r="15" fill={c} />
  return null
}

/** Волосы поверх головы: чёлка, стрижка, борода, очки. */
function front(style: ArtHair, c: string): ReactNode {
  switch (style) {
    case 'long':
    case 'bob':
      return <path d="M71 100 C70 78 84 68 100 68 C118 68 131 78 129 100 C122 90 110 84 98 82 C90 90 80 96 71 100 Z" fill={c} />
    case 'bun':
      return <path d="M71 100 C70 78 84 70 100 70 C116 70 130 78 129 100 C124 88 112 82 100 82 C88 82 76 88 71 100 Z" fill={c} />
    case 'short':
      return <path d="M71 98 C69 74 86 66 100 66 C116 66 132 74 129 98 C126 88 118 82 100 82 C84 82 75 88 71 98 Z" fill={c} />
    case 'quiff':
      return <path d="M71 98 C68 72 84 62 104 62 C122 62 134 74 129 98 C126 88 120 84 112 82 C104 86 90 84 82 80 C76 86 73 92 71 98 Z" fill={c} />
    case 'beard':
      return (
        <>
          <path d="M71 98 C69 74 86 66 100 66 C116 66 132 74 129 98 C126 88 118 82 100 82 C84 82 75 88 71 98 Z" fill={c} />
          <path d="M72 108 C72 132 86 140 100 140 C114 140 128 132 128 108 C124 120 116 126 100 126 C84 126 76 120 72 108 Z" fill={c} />
          <path d="M92 121 Q100 125 108 121" fill="none" stroke="#fff" strokeOpacity=".7" strokeWidth="2.4" strokeLinecap="round" />
        </>
      )
    case 'glasses':
      return (
        <>
          <path d="M71 96 C70 76 86 68 100 68 C116 68 131 76 129 96 C124 86 116 80 100 80 C86 80 76 86 71 96 Z" fill={c} />
          <g fill="none" stroke="#2B3A3E" strokeWidth="2">
            <rect x="80" y="100" width="17" height="14" rx="5" />
            <rect x="103" y="100" width="17" height="14" rx="5" />
            <path d="M97 106 L103 106" />
          </g>
        </>
      )
    default:
      return null
  }
}
