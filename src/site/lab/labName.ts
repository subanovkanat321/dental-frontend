/** «Дент-Арт Проба» → «ДП» — буквы на плитке. */
export function initials(name: string): string {
  const words = name.split(/[\s«»"“”().,-]+/).filter(Boolean)
  return ((words[0]?.[0] ?? '') + (words.length > 1 ? words.at(-1)![0]! : '')).toUpperCase()
}

const COMMON = /^(?:стоматологическ(?:ая клиника|ий центр|ий кабинет)|стоматология|клиника|медицинский центр|медцентр)\s+/i

/** «Стоматология «Улыбка»» → «Улыбка» — в тесной строке: клинику узнают по имени, а общее слово съедает место. Одна буква после него — как есть. */
export function shortClinic(name: string): string {
  const rest = name.trim().replace(COMMON, '').replace(/^[«"“](.+)[»"”]$/, '$1')
  return rest.length > 2 ? rest : name
}

const TONES = 5

/** Цвет плитки — от имени: у одной клиники он всегда один, глаз находит её в списке быстрее, чем по буквам. */
export const nameTone = (name: string): number => [...name].reduce((sum, ch) => sum + ch.codePointAt(0)!, 0) % TONES

/** Галочка сервера у того, кто свою часть уже сдал (LabTeam.makers). */
const DONE = ' ✓'

/** Техники строкой — «Азамат ✓, Бакыт»: фамилии в тесной строке не помещаются. Тёзкам — с первой буквой второго слова. */
export function shortNames(names: string, all: string[]): string {
  return names.split(', ').map((entry) => {
    const done = entry.endsWith(DONE)
    const name = done ? entry.slice(0, -DONE.length) : entry
    const [first = name, second] = name.split(' ')
    const twin = all.some((other) => other !== name && other.split(' ')[0] === first)
    return (twin && second ? `${first} ${second[0]}.` : first) + (done ? DONE : '')
  }).join(', ')
}

/** Длинные слова мастерской — с мягким переносом: на узкой карточке доски «металлокерамическая» рвалось посреди слога. */
export const soft = (text: string) => text.replace(/(металло|индиви|моделиро)(?=[а-яё]{4})/gi, '$1\u00AD')
