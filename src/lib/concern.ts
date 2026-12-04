/**
 * «Опишите, что беспокоит» в подборе клиники на tish.kg (2026-12-02): пациент пишет своими словами — «болит зуб ночью»,
 * «ребёнку 5 лет пломба», «хочу брекеты», «тиш ооруйт» — и получает раздел услуг (тему страницы цен /prices/<slug>) и
 * клиники с ним. Работает без ИИ: правила по основам слов, по-русски и по-кыргызски. Только подсказка, не диагноз: точно
 * скажет врач — так и пишет страница. Текст никуда не уходит (ИИ — только по кнопке, если правила не поняли, ConcernController).
 */
export type ConcernMatch = {
  /** тема страницы цен (slug PriceTopic бэкенда) */
  topic: string
  /** похоже на острую боль, отёк, травму — предложить «Свободно сегодня» */
  urgent: boolean
  /** речь о ребёнке — детский врач */
  kids: boolean
}

const norm = (s: string) => ` ${s.toLowerCase().replaceAll('ё', 'е').replace(/[^a-zа-яөүң0-9]+/g, ' ').trim()} `

/** Правило: тема и основы слов (с пробелом впереди — только начало слова). Порядок — от частного к общему. */
const RULES: [string, string[]][] = [
  ['udalenie-zuba-mudrosti', ['мудрост', ' восьмерк', ' восьмой', 'акыл тиш', 'wisdom']],
  ['brekety', ['брекет', 'элайнер', 'капп', 'ортодонт', 'прикус', 'кривые зуб', 'кривой зуб', 'ровные зуб', 'выровнять', 'исправить зуб', 'кыйшык', 'brace', 'aligner', 'crooked', 'straighten', 'overbite', 'orthodont']],
  ['implantaciya', ['имплант', 'нет зуба', 'нету зуба', 'нет зубов', 'вставить зуб', 'потерял зуб', 'выпал зуб', 'тиш жок', 'тишим жок', 'implant', 'missing tooth', 'missing teeth', 'lost a tooth', 'lost tooth']],
  ['viniry', ['винир', 'люминир', 'veneer']],
  ['otbelivanie-zubov', ['отбел', 'белые зуб', 'белее', 'желтые зуб', 'пожелт', 'агарт', 'ак тиш', 'сары тиш', 'whiten', 'whiter', 'yellow teeth', 'stained teeth']],
  ['koronka-na-zub', ['коронк', 'протез', ' мост', 'сломался зуб', 'зуб сломал', 'раскрошил', 'таажы', 'crown', 'bridge', 'denture', 'broken tooth', 'tooth broke', 'cracked']],
  ['lechenie-kanalov', ['канал', ' нерв', 'пульпит', 'ночью', 'ночам', 'пульсир', 'дергает', 'отдает в', 'стреляет', 'түнү', 'түн ичинде', 'root canal', ' nerve', 'at night', 'throbbing', 'pulpitis']],
  ['udalenie-zuba', ['удал', 'вырва', 'выдерн', 'шатает', 'качает', 'корень остал', 'жулд', 'сууруп', 'алдыр', 'extract', 'pull out', 'pulled', 'remove a tooth', 'remove tooth', 'loose tooth', 'wobbly']],
  ['chistka-zubov', ['чистк', 'почистить', 'камень', 'камни', 'налет', 'запах изо', 'запах со рта', 'кровоточ', 'кровь из десн', 'десна', 'десны', 'тазала', 'таш бас', 'кан ага', 'cleaning', 'clean my teeth', 'tartar', 'plaque', 'bad breath', 'bleeding', ' gum']],
  ['lechenie-kariesa', ['кариес', 'пломб', 'дырк', 'дыра', 'черн', 'темн', 'пятно', 'скол', 'откол', 'реагирует', 'холодно', 'холодное', 'сладкое', 'чувствит', 'тешик', 'кара так', 'карарган', 'cavity', 'cavities', 'filling', ' hole', 'black spot', 'dark spot', 'chipped', 'sensitive', 'cold drinks', 'sweets']],
  ['snimok-zuba', ['снимок', 'снимк', 'рентген', ' кт ', 'томограф', 'панорам', 'сүрөт', 'x ray', 'xray', ' ct ', 'scan']],
]

/** Острая боль, отёк, травма — к врачу сегодня. */
const URGENT = ['болит', 'боль', 'больно', 'ноет', 'ныть', 'опух', 'отек', 'флюс', 'щека', 'температур', 'ударил', 'выбил', 'травм', 'ооруйт', 'ооруп', 'оорут', 'ооруу', 'шишип', 'шишик', 'ночью', 'түнү', 'hurt', 'pain', 'ache', 'swell', 'swollen', 'abscess', 'fever', 'knocked', 'at night']

/** Ребёнок: «ребёнку», «сыну 5 лет», «дочке», «малыш», «бала», «кызыма». */
const KIDS = ['ребен', 'дет', ' сын', ' доч', 'малыш', 'молочн', 'школьн', ' бала', 'балам', 'балдар', 'уулум', 'кызым', 'небере', 'внук', 'внучк', 'child', ' kid', ' son ', 'daughter', 'baby tooth', 'baby teeth', 'toddler']

/** Боль без подробностей, осмотр, «не знаю» — консультация. */
const GENERAL = ['болит', 'боль', 'ноет', 'опух', 'флюс', 'осмотр', 'консульт', 'провер', 'посмотреть', 'не знаю', 'зуб', 'ооруйт', 'ооруп', 'тиш', 'кароо', 'tooth', 'teeth', 'check up', 'checkup', 'consult', 'dont know', 'not sure']

/** Возраст «5 лет», «7 жаш» — младше 14: ребёнок. */
function childAge(text: string): boolean {
  const m = text.match(/(\d{1,2})\s*(лет|год|годик|жаш|years? old|yo\b)/)
  return m != null && Number(m[1]) < 14
}

/**
 * Тема по тексту пациента; не понял — null (тогда «выберите услугу» или, если включено, «спросить ИИ»). Ребёнок без
 * другой темы — «Детский стоматолог»; ребёнок с темой («ребёнку пломба») — тема, а детский врач — фильтром (kids).
 */
export function matchConcern(text: string): ConcernMatch | null {
  const t = norm(text)
  if (t.trim().length < 3) return null
  const has = (words: string[]) => words.some((w) => t.includes(w))
  const kids = has(KIDS) || childAge(t)
  const urgent = has(URGENT)
  const rule = RULES.find(([, words]) => has(words))
  if (rule) {
    // «Хочу удалить налёт» — чистка, не удаление зуба
    if (rule[0] === 'udalenie-zuba' && has(['налет', 'камень', 'камни', 'пигмент'])) return { topic: 'chistka-zubov', urgent, kids }
    // У ребёнка брекеты, имплант, виниры — как есть; остальное лечит детский врач, тема та же
    return { topic: rule[0], urgent, kids }
  }
  if (kids) return { topic: 'detskiy-stomatolog', urgent, kids }
  if (has(GENERAL)) return { topic: 'konsultaciya-stomatologa', urgent, kids }
  return null
}

/** Примеры под полем — нажал и сразу видно, как это работает. */
export const CONCERN_EXAMPLES = {
  ru: ['Болит зуб ночью', 'Ребёнку 5 лет пломба', 'Хочу брекеты', 'Кровоточат дёсны'],
  ky: ['Түнү тиш ооруйт', 'Балама пломба керек', 'Брекет койдургум келет', 'Тиш жулдуруу'],
  en: ['Toothache at night', 'Filling for my 5 year old', 'I want braces', 'Bleeding gums'],
}
