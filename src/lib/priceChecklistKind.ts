/** Какой чек-лист «Что уточнить, когда сравниваете цены» (PriceChecklist) показать. */
export type ChecklistKind = 'IMPLANT' | 'CROWN' | 'BRACES' | 'GENERAL'

/** Темы страниц цен (slug PricePages) с чек-листом: имплантация, коронка и виниры, брекеты. */
export function checklistForTopic(slug: string): ChecklistKind | null {
  return slug === 'implantaciya' ? 'IMPLANT' : slug === 'koronka-na-zub' || slug === 'viniry' ? 'CROWN' : slug === 'brekety' ? 'BRACES' : null
}

/** Вид запроса «Второго мнения» → чек-лист: имплант, коронка, брекеты; остальное — общие вопросы. */
export function checklistForOpinion(kind: string): ChecklistKind {
  return kind === 'IMPLANT' || kind === 'CROWN' || kind === 'BRACES' ? kind : 'GENERAL'
}
