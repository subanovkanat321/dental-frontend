/**
 * «Образование и сертификаты» врача — свободный текст из его профиля (как набрал врач или админ: «КГМА , стоматологический
 * факультет 2016-2021 . ОШГУ 2021-2023 ординатура»). Делаем из него аккуратный список для страницы врача:
 * - пункты — по строкам, «;» и концу предложения («. » перед заглавной; не после сокращений вроде «г.», «им.»);
 * - пробел перед знаком препинания убираем («КГМА ,» → «КГМА,»), лишние пробелы — тоже;
 * - диапазон лет — через короткое тире: «2016-2021» → «2016–2021»;
 * - если в пункте ровно один год или диапазон, он выносится отдельно (на странице — выделенная метка слева).
 * Текст не теряется: удаляются только пробелы, точки в конце пункта и вынесенный год. Не уверены — пункт как есть.
 */
export type EducationItem = { years: string | null; text: string }

const UPPER = 'A-ZА-ЯЁӨҮҢ'
/** Год 19xx/20xx или диапазон (второй год может быть «2023» или «н.в.»), с необязательным «г.»/«гг.»/«ж.» следом. */
const YEAR = String.raw`(?:19|20)\d{2}(?:\s*[-–—]\s*(?:(?:19|20)\d{2}|н\.\s?в\.?|по\s+н\.\s?в\.?))?(?:\s*(?:гг?|жж?)\.)?`
const YEAR_RE = new RegExp(String.raw`(?<![\d.])${YEAR}(?![\d])`, 'g')

/** Пробелы и тире: «КГМА ,» → «КГМА,», «2016 - 2021» → «2016–2021». */
export function tidyEducation(s: string): string {
  return s
    .replace(/[ \t\u00a0]+/g, ' ')
    .replace(/ +([,.;:!?)»])/g, '$1')
    .replace(/([(«]) +/g, '$1')
    .replace(/((?:19|20)\d{2}) ?[-–—] ?((?:19|20)\d{2})/g, '$1–$2')
    .replace(/,(?=[^\s\d])/g, ', ')
    .trim()
}

/** Конец предложения: «. » перед заглавной, но не после короткого сокращения в нижнем регистре («г. Бишкек», «им. Ахунбаева»). */
function splitSentences(line: string): string[] {
  const out: string[] = []
  let start = 0
  const re = new RegExp(String.raw`\.\s+(?=[${UPPER}«"])`, 'g')
  for (let m = re.exec(line); m; m = re.exec(line)) {
    const before = line.slice(start, m.index)
    const lastWord = before.split(/\s/).pop() ?? ''
    if (/^[a-zа-яёөүң]{1,3}$/.test(lastWord) || /^[A-ZА-ЯЁӨҮҢ]$/.test(lastWord)) continue
    out.push(line.slice(start, m.index))
    start = m.index + m[0].length
  }
  out.push(line.slice(start))
  return out
}

function trimItem(s: string): string {
  return s.replace(/^[\s,;:–—-]+/, '').replace(/[\s,;:–—-]+$/, '').replace(/(?<!(?:^|[\s.])[a-zа-яёөүң]{1,3})\.$/, '').trim()
}

/** Год из пункта: ровно одно упоминание — вынести; иначе (нет или несколько) — пункт как есть. */
function withYears(item: string): EducationItem {
  const found = item.match(YEAR_RE) ?? []
  if (found.length !== 1) return { years: null, text: item }
  const years = found[0].replace(/\s*(?:гг?|жж?)\.$/, '').replace(/\s*[-—]\s*/, '–').replace(/\s*–\s*/, '–')
  const rest = trimItem(tidyEducation(item.replace(YEAR_RE, ' , ').replace(/(?:\s*,\s*)+/g, ', ').replace(/\(\s*,?\s*\)/g, '')))
  if (!/[\p{L}]/u.test(rest)) return { years: null, text: item }
  return { years, text: rest }
}

export function educationItems(raw: string | null | undefined): EducationItem[] {
  if (!raw?.trim()) return []
  return raw
    .split(/\r?\n|;/)
    .flatMap((line) => splitSentences(tidyEducation(line)))
    .map(trimItem)
    .filter((s) => /[\p{L}\d]/u.test(s))
    .map(withYears)
}
