/**
 * «Лечить самому или направить?» — короткая проверка сложности лечения каналов. Свой список по общепринятым признакам сложности
 * (общее здоровье, обезболивание, доступ, форма и проходимость каналов, прежнее лечение), не бланк какой-либо ассоциации. Подсказка врачу:
 * решает он. Все тексты — здесь, чтобы врач мог проверить их, не читая код.
 */
export type Level = 'prepare' | 'refer'
export type CheckRow = { id: string; title: string; prepare?: string; refer?: string }

export const ENDO_CHECK: CheckRow[] = [
  { id: 'health', title: 'Здоровье', prepare: 'есть болезнь — согласовать с лечащим врачом', refer: 'тяжёлая или без контроля' },
  { id: 'numb', title: 'Обезболивание', prepare: 'острый пульпит нижнего моляра', refer: 'в прошлый раз не подействовало' },
  { id: 'open', title: 'Рот открывается', prepare: 'с трудом', refer: 'инструмент не ввести' },
  { id: 'curve', title: 'Изгиб корня', prepare: 'заметный, до 30°', refer: 'больше 30° или буквой S' },
  { id: 'seen', title: 'Каналы на снимке', prepare: 'узкие, но видны', refer: 'не видны' },
  { id: 'shape', title: 'Форма каналов', prepare: 'дополнительный канал или C-образный' },
  { id: 'apex', title: 'Верхушка корня', prepare: 'не сформирована', refer: 'рассасывается' },
  { id: 'redo', title: 'Каналы уже лечили', prepare: 'да, без осложнений', refer: 'уступ, обломок или перфорация' },
  { id: 'gum', title: 'Карман у зуба', prepare: 'соединяется с очагом у корня', refer: 'узкий и глубокий — возможна трещина' },
  { id: 'crown', title: 'Стенки зуба', prepare: 'перед кофердамом нужно восстановить', refer: 'неясно, можно ли сохранить зуб' },
  { id: 'nerve', title: 'Нижнечелюстной нерв', prepare: 'верхушка корня рядом' },
]

export type Answers = Record<string, Level | undefined>

export type Verdict = { level: Level | 'ok' | 'none'; title: string; reasons: string[] }

const lines = (a: Answers, level: Level) => ENDO_CHECK.filter((r) => a[r.id] === level && r[level]).map((r) => `${r.title.toLowerCase()}: ${r[level]}`)

export function verdict(a: Answers): Verdict {
  const refer = lines(a, 'refer')
  if (refer.length) return { level: 'refer', title: 'Лучше направить', reasons: refer }
  const prepare = lines(a, 'prepare')
  // Каждая трудность по отдельности посильна, несколько сразу — уже повод подумать о направлении
  if (prepare.length >= 3) return { level: 'refer', title: 'Сложностей несколько — подумайте о направлении', reasons: prepare }
  if (prepare.length) return { level: 'prepare', title: 'Можно лечить, если подготовиться', reasons: prepare }
  return { level: 'none', title: 'Отметьте, что подходит', reasons: [] }
}
