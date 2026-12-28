import type { LineIconName } from '../layout/LineIcon'
import type { ReasonKey } from './reasons'

/** Значок и тон плитки: тон — класс `tone-*` приложения пациента; на сайтах клиник плитка остаётся цветом клиники. */
export type Mark = { icon: LineIconName; tone: string }

/** Причины визита — рисунками, а не эмодзи: у каждого телефона эмодзи свои, и рядом с остальными значками они чужие. */
export const REASON_MARK: Record<ReasonKey | 'other', Mark> = {
  pain: { icon: 'pulse', tone: 'pain' }, exam: { icon: 'search', tone: 'visits' }, treat: { icon: 'filling', tone: 'treatment' },
  kid: { icon: 'family', tone: 'family' }, clean: { icon: 'sparkles', tone: 'care' }, remove: { icon: 'toothOut', tone: 'clinics' },
  ortho: { icon: 'tooth', tone: 'home' }, braces: { icon: 'braces', tone: 'visits' }, unsure: { icon: 'help', tone: 'bonuses' },
  firstExam: { icon: 'heart', tone: 'care' }, prevent: { icon: 'shield', tone: 'home' }, other: { icon: 'list', tone: 'profile' },
}

const SERVICES: [string, Mark][] = [
  ['брекет', { icon: 'braces', tone: 'visits' }], ['элайнер', { icon: 'braces', tone: 'visits' }], ['ортодонт', { icon: 'braces', tone: 'visits' }],
  ['чистк', { icon: 'sparkles', tone: 'care' }], ['гигиен', { icon: 'sparkles', tone: 'care' }], ['отбел', { icon: 'sparkles', tone: 'care' }],
  ['удален', { icon: 'toothOut', tone: 'clinics' }], ['канал', { icon: 'canal', tone: 'treatment' }],
  ['имплант', { icon: 'implant', tone: 'profile' }], ['протез', { icon: 'crown', tone: 'bonuses' }], ['коронк', { icon: 'crown', tone: 'bonuses' }],
  ['винир', { icon: 'crown', tone: 'bonuses' }], ['детск', { icon: 'family', tone: 'family' }], ['ребен', { icon: 'family', tone: 'family' }],
  ['осмотр', { icon: 'search', tone: 'visits' }], ['консульт', { icon: 'chat', tone: 'home' }], ['снимок', { icon: 'image', tone: 'profile' }],
  ['рентген', { icon: 'image', tone: 'profile' }], ['боль', { icon: 'pulse', tone: 'pain' }],
  ['кариес', { icon: 'filling', tone: 'treatment' }], ['пломб', { icon: 'filling', tone: 'treatment' }],
]

/** Значок услуги — по словам в названии; незнакомая — зуб. */
export function serviceMark(name?: string | null): Mark {
  const n = (name ?? '').toLowerCase().replaceAll('ё', 'е')
  return SERVICES.find(([word]) => n.includes(word))?.[1] ?? { icon: 'tooth', tone: 'treatment' }
}
