/**
 * Названия этапов внутри фразы: ['КТ или снимок', 'Коронка'] → «КТ или снимок + коронка» — первая буква строчная, кроме
 * сокращений (КТ, ОПТГ) и латинских названий («All-on-4…»). Как Treatment.inline бэкенда.
 */
export function inlineStages(labels: string[], separator: string): string {
  return labels.map((l) => (l.length > 1 && l[1] !== l[1]!.toLowerCase()) || /^[A-Za-z]/.test(l) ? l : l[0]!.toLowerCase() + l.slice(1)).join(separator)
}
