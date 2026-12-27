import { isStopPhrase, pickChoice, REST_ON_SCREEN, speakable, stripWakeWord, yesNo } from './speechText'

/**
 * Массовая проверка голоса «Альтрона» (владелец 2026-12-25: «составь прям сотни тысяч кейсов на альтрона и проверь»):
 * как понимаются короткие ответы голосом («да», «нет», «стоп», обращение по имени, выбор варианта) и что читается вслух.
 * Фразы строит генератор с постоянным зерном — каждый запуск проверяет одно и то же. Правильный ответ знает генератор
 * (он собрал фразу из частей и помнит, что в неё вложил), а не проверяемый код.
 * <p>
 * Как судим. Неверный ответ — ошибка: словом «запиши» отменили запись, назвали одного пациента — выбрали другого, вслух
 * прозвучал телефон. Не взяться — можно: такая фраза уходит серверу обычным вопросом, и он разбирает её своими правилами
 * (CardWords, FollowUp). Поэтому у каждого семейства три числа: сколько фраз не поняло приложение, сколько из них
 * поймёт сервер и сколько не поймёт никто, — и потолок на «никто». В конце печатается таблица.
 */

// ——— Генератор: постоянное зерно

function seeded(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const random = seeded(20261225)
const int = (below: number) => Math.floor(random() * below)
const pick = <T>(items: readonly T[]): T => items[int(items.length)]!

/** Несколько разных элементов списка, в случайном порядке. */
function some<T>(items: readonly T[], count: number): T[] {
  const rest = [...items]
  const out: T[] = []
  while (out.length < count && rest.length > 0) out.push(rest.splice(int(rest.length), 1)[0]!)
  return out
}

// ——— Учёт: семейство → сколько случаев, сколько ушло серверу, сколько не понял никто, сколько неверных

type Row = { cases: number; server: number; nobody: number; wrong: number; shown: string[]; missed: Map<string, number> }

const table = new Map<string, Row>()
const phrases = new Set<string>()
/** Сколько тестов файла отработало: общий счёт фраз сверяем, только когда запускали все. */
let ran = 0
const TESTS = 5
/** Разных фраз во всём файле — не меньше (потолок снизу: генератор нельзя незаметно урезать). */
const AT_LEAST = 60_000
/**
 * Сколько процентов фраз семейства может остаться без ответа приложения. У ответов на карточку и «стоп» считаем фразы,
 * которые не поймёт никто — ни приложение, ни сервер; у выбора кнопки — которые приложение не выбрало само и отдало
 * серверу обычным текстом. По умолчанию 0; где больше — причина рядом. Числа — достигнутые: вырастут — тест упадёт.
 */
const MAY_SKIP: Record<string, number> = {
  // «Ок, Альтрон» в ответ на карточку — как обращение без вопроса: приложение скажет «Слушаю»
  'да/нет: согласие': 0.5,
  // Одно «не»: распознавание так обрывает и «не… так, на 16:00» — отказом не считаем
  'да/нет: отказ': 6,
  // «В пятницу в 10:30» при кнопке «пт 25 дек 10:30», «25-го в 10:30»: день недели и число разбирает сервер
  'выбор: день и время': 37,
  // На кнопке «Садыкова А.»: имя врача («к Айгерим на 10:00») по ней не узнать
  'выбор: врач и время': 55,
  // «Асанов» и «Асанова» на соседних кнопках: «Асановой» подходит к обеим
  'выбор: фамилия в падеже': 2,
  // «Оплата наличными»: слова «оплата» на кнопке нет
  'выбор: способ оплаты': 16,
  // «Наличными» при шаге «Оплата 1 500 сом, наличные» и кнопке «Наличные»: подходит к обеим
  'выбор: итог приёма': 16,
  // Время без минут и словами («в три», «полчетвёртого», «15 30») читает сервер (FollowUp) — так задумано
  'выбор: время без минут и словами': 70,
}

/**
 * @param want ответы, которые генератор считает верными
 * @param passed ответ «не взялась» (фраза уйдёт серверу); null — здесь так отвечать нельзя
 * @param server сервер такую фразу поймёт сам
 */
function judge(family: string, said: string, got: string, want: readonly string[], passed: string | null, server = false, about = ''): void {
  let row = table.get(family)
  if (!row) table.set(family, (row = { cases: 0, server: 0, nobody: 0, wrong: 0, shown: [], missed: new Map() }))
  row.cases++
  phrases.add(said)
  if (want.includes(got)) return
  if (passed !== null && got === passed) {
    // Не выбранная кнопка — это вопрос серверу: его разберут FollowUp и ИИ (здесь не проверяется)
    if (server || family.startsWith('выбор')) row.server++
    else {
      row.nobody++
      // Одна и та же фраза с разным регистром, знаками и обращением — одна строка
      const key = said.toLowerCase().replace(/альтрон|ультрон|алтрон|altron|эй|окей|слушай/g, '').replace(/[^\p{L}\p{N}:]+/gu, ' ').trim()
      row.missed.set(key, (row.missed.get(key) ?? 0) + 1)
    }
    return
  }
  row.wrong++
  if (row.shown.length < 12) row.shown.push(`${family}: «${said}»${about ? ` (${about})` : ''} → ${got}, верно: ${want.join(' или ')}`)
}

/** Неверные ответы семейств с таким началом названия и семейства, где «не понял никто» больше потолка. */
function failures(prefix: string): string[] {
  ran++
  const out: string[] = []
  for (const [name, row] of table) {
    if (!name.startsWith(prefix)) continue
    out.push(...row.shown)
    const share = (100 * (name.startsWith('выбор') ? row.server : row.nobody)) / row.cases
    if (share > (MAY_SKIP[name] ?? 0)) out.push(`${name}: без ответа приложения ${share.toFixed(1)}% — больше потолка ${MAY_SKIP[name] ?? 0}%`)
  }
  return out
}

afterAll(() => {
  const share = (n: number, of: number) => (n === 0 ? '0' : `${((100 * n) / of).toFixed(1)}%`).padStart(7)
  const lines = [...table].map(([name, row]) =>
    `${name.padEnd(48)}${String(row.cases).padStart(8)}${share(row.server, row.cases)}${share(row.nobody, row.cases)}${String(row.wrong).padStart(8)}`)
  const cases = [...table.values()].reduce((sum, row) => sum + row.cases, 0)
  const wrong = [...table.values()].reduce((sum, row) => sum + row.wrong, 0)
  const report = [`${'семейство'.padEnd(48)}${'случаев'.padStart(8)}${'сервер'.padStart(7)}${'никто'.padStart(7)}${'неверно'.padStart(8)}`, ...lines,
    `ВСЕГО случаев ${cases}, разных фраз ${phrases.size}, неверно ${wrong}`]
  // MASS_MISSED=1 npx vitest run src/voice/mass.test.ts — что именно не понял никто (по убыванию)
  if (process.env.MASS_MISSED) {
    for (const [name, row] of table) {
      if (row.missed.size === 0) continue
      const top = [...row.missed].sort((a, b) => b[1] - a[1]).slice(0, 40).map(([key, count]) => `${key} ×${count}`)
      report.push(`${name} — не понял никто (${row.missed.size} разных): ${top.join('; ')}`)
    }
  }
  // Мимо console: в прошедшем тесте его вывод не показывают, а таблица нужна при каждом запуске
  process.stdout.write(`${report.join('\n')}\n`)
  if (ran === TESTS) expect(phrases.size).toBeGreaterThanOrEqual(AT_LEAST)
})

// ——— Как фразу слышит распознавание и пишет человек: регистр, знаки, «ё», обращение по имени в начале и в конце

const CALLS = ['Альтрон, ', 'альтрон ', 'Альтрон! ', 'Ультрон, ', 'алтрон ', 'Эй, Альтрон, ', 'Окей, Альтрон. ', 'Слушай, Альтрон, ', 'Altron, ',
  'Альтрон — ']
const CALLED_LAST = [', Альтрон', ' альтрон', ', Ультрон.', ', Альтрон!']

function voiced(phrase: string): string[] {
  const capital = phrase[0]!.toUpperCase() + phrase.slice(1)
  const out = [phrase, capital, phrase.toUpperCase(), `${capital}.`, `${phrase}!`, `${capital}…`, ` ${phrase} `, phrase.replace(/ё/g, 'е'),
    phrase.replace(/,/g, ''), phrase.replace(/, /g, ' — ')]
  for (const call of CALLS) out.push(call + phrase)
  for (const last of CALLED_LAST) out.push(phrase + last)
  return [...new Set(out)]
}

// ——— Карточки, как их пишет сервер (Cards.card), и его правила ответа словом (CardWords.decide)

type Kind = 'TASK' | 'BOOK' | 'RESCHEDULE' | 'CANCEL' | 'DONE' | 'NO_SHOW' | 'VISIT'

const CARDS: { kind: Kind; text: string }[] = [
  { kind: 'BOOK', text: '📅 Записать?\n🦷 Маматов Б.\n🧑‍⚕️ Врач: Садыкова Айгерим\n🕒 завтра, 15:00–16:00 (1 час)\n💉 Лечение кариеса' },
  // Перед карточкой — пояснение: «Записать?» не в первой строке
  { kind: 'BOOK', text: 'В 15:00 занято — ближайшее свободное время 15:30.\n\n📅 Записать?\n🦷 Токтогулова А. — новый пациент, без номера\n'
    + '🧑‍⚕️ Врач: Садыкова Айгерим\n🕒 завтра, 15:30–16:00 (30 мин)\n⚠️ Вне часов работы врача.' },
  { kind: 'RESCHEDULE', text: '🔄 Перенести запись?\n🦷 Маматов Б. · Садыкова Айгерим\nБыло: завтра, 15:00–16:00\nСтанет: пт 25 дек, 10:00–11:00 (1 час)' },
  { kind: 'CANCEL', text: '✖ Отменить запись?\n🦷 Маматов Б. · завтра, 15:00 · Лечение кариеса · Садыкова Айгерим' },
  { kind: 'DONE', text: '✔️ Отметить «Пришёл»?\n🦷 Маматов Б. · сегодня, 10:00 · Садыкова Айгерим' },
  { kind: 'NO_SHOW', text: '🚫 Отметить «Неявка»?\n🦷 Маматов Б. · сегодня, 10:00 · Садыкова Айгерим' },
  { kind: 'TASK', text: '📝 Создать задачу?\n«Позвонить в лабораторию насчёт коронки»\n⏰ Срок: завтра, 10:00\n👤 Исполнитель: вы' },
  // Слова «записать» и «отменить» — в названии задачи, а не в вопросе карточки
  { kind: 'TASK', text: '📝 Создать задачу?\n«Записать Асанова на чистку и отменить старую запись»\n⏰ Срок: без срока\n👤 Исполнитель: вы\n'
    + '🦷 Пациент: Асанов Б.' },
  { kind: 'VISIT', text: '🦷 Итог приёма: Маматов Б. · сегодня, 10:00 · Садыкова Айгерим\nОтметьте галочками, что сделать, и нажмите «✅ Да».\n'
    + 'Зубную формулу и план лечения бот не меняет — это в медкарте.' },
]

const words = (list: string) => new Set(list.split(' '))
const SERVER_YES = words('да ага угу ооба подтверждаю подтверди подтверждай подтвердить верно правильно согласен согласна ок окей давай хорошо '
  + 'конечно отлично точно сохрани сохранить сохраняй оформи оформляй делай сделай')
const SERVER_BOOK = words('запиши запишите записать записывай записывайте записываем запишем')
const SERVER_MOVE = words('перенеси перенести переноси перенесите')
const SERVER_CANCEL = words('отмена отмени отменить отменяй отмените отменяем')
const SERVER_NO = words('нет жок передумал передумала')
const SERVER_SOFT = words('все так его ее пожалуйста можно теперь тогда ну и вот это спасибо')
const SERVER_NO_NEED = /^(нет )?не (надо|нужно)( записывать| отменять| переносить)?$/
const SERVER_SO = /^((да|ну) )*(все|это) так$/
const SERVER_WRONG = /^(нет )?(это )?(не так|не то|не верно|неверно|неправильно|не правильно|ошибка|ты ошибся|исправь|измени|поменяй|изменить|исправить)$/

/**
 * Что о такой фразе решит сервер — его правила (CardWords.decide), переписанные сюда: по ним видно, где приложение
 * спорит с сервером, и кто поймёт фразу, за которую оно не взялось. Поменяли слова на сервере — поменять и здесь.
 */
function serverSays(text: string, kind: Kind): 'yes' | 'no' | 'wrong' | null {
  const t = text.trim().toLowerCase().replace(/ё/g, 'е').split(/[^\p{L}\p{N}:.-]+/u).map((w) => w.replace(/^[:.-]+|[:.-]+$/g, ''))
    .filter(Boolean).join(' ').replace(/(?<=\S) (альтрон|ультрон|алтрон)$/, '')
  if (!t || t.length > 60) return null
  if (SERVER_NO_NEED.test(t)) return 'no'
  if (SERVER_WRONG.test(t)) return 'wrong'
  if (SERVER_SO.test(t)) return 'yes'
  let yes = false
  let no = false
  for (const w of t.split(' ')) {
    if (SERVER_YES.has(w) || (kind === 'BOOK' && SERVER_BOOK.has(w)) || (kind === 'RESCHEDULE' && SERVER_MOVE.has(w))
      || (kind === 'CANCEL' && SERVER_CANCEL.has(w))) yes = true
    else if (SERVER_NO.has(w) || SERVER_CANCEL.has(w)) no = true
    else if (!SERVER_SOFT.has(w)) return null
  }
  return yes === no ? (yes ? 'wrong' : null) : yes ? 'yes' : 'no'
}

/** Ответ на карточку: что решило приложение, и поймёт ли сервер, если приложение не взялось. */
function decided(family: string, said: string, card: { kind: Kind; text: string }, want: 'yes' | 'no' | null, mayPass = true): void {
  const got = yesNo(said, card.text)
  const server = serverSays(stripWakeWord(said), card.kind) === want
  judge(family, said, String(got), [String(want)], mayPass && want !== null ? 'null' : null, server, card.kind)
}

// ——— Люди и время для фраз: только вымышленные

const ACCUSED = ['Маматова', 'Токтогулову', 'Асанова', 'Садыкову Гульнару', 'Жумабекова Нурбека']
const WHEN = ['сегодня', 'завтра', 'послезавтра', 'в пятницу', 'в понедельник', '25 декабря']
const AT = ['в 15:00', 'на 10:30', 'в три', 'на полпятого', 'в 9 утра']
const ASKS = ['кто следующий', 'что у меня сегодня', 'что у меня завтра', 'кто не подтвердил', 'есть свободное время завтра', 'сколько в кассе',
  'кто должен', 'какая погода завтра', 'покажи расписание на пятницу', 'сколько пациентов было вчера', 'как принять оплату',
  'где найти должников', 'дай ссылку клиники', 'когда записан Маматов', 'сколько должна Токтогулова', 'свободно ли завтра в 15:00']

/** Команды и вопросы — то, что ответом на карточку и выбором кнопки не является. */
function requests(): string[] {
  const out = [...ASKS]
  for (const who of ACCUSED) {
    for (const day of WHEN) {
      for (const at of AT) {
        out.push(`${pick(['запиши', 'запишите', 'записать', 'нужно записать'])} ${who} ${day} ${at}`)
        out.push(`${pick(['перенеси', 'перенести', 'перенесите'])} ${who} на ${day.replace(/^в /, '')} ${at}`)
      }
      out.push(`${pick(['отмени', 'отменить', 'отмените'])} запись ${who} ${day}`)
      out.push(`${pick(['отметь, что пришёл', 'поставь неявку', 'напомни позвонить'])} ${who} ${day}`)
    }
  }
  return out
}

const REQUESTS = requests()

test('«да» и «нет»: согласие и отказ — только настоящие, и только с той карточкой, о которой спросили', () => {
  // Согласие — любыми словами, которыми соглашаются вслух
  const agree: string[] = []
  for (const core of ['да', 'ага', 'угу', 'подтверждаю', 'верно', 'правильно', 'давай', 'хорошо', 'конечно', 'согласен', 'согласна', 'ок', 'окей',
    'подтверди', 'подтверждай', 'точно', 'отлично', 'сохрани', 'ооба']) {
    for (const lead of ['', 'да, ', 'ну ', 'ага, ', 'да да, ', 'ну да, ']) {
      for (const tail of ['', ', пожалуйста', ', спасибо', ', давай']) {
        if (!tail.includes(core)) agree.push(`${lead}${core}${tail}`)
      }
    }
  }
  for (const core of ['верно', 'правильно', 'так', 'точно']) {
    for (const lead of ['всё ', 'да, всё ', 'да, это ', 'ну всё ']) agree.push(`${lead}${core}`)
  }
  // «Ладно» не строим: согласие это или «ладно, не надо» — решать владельцу (в отчёте)
  agree.push('да-да', 'да, да, да', 'да, всё верно, спасибо')
  for (const phrase of agree) {
    for (const card of CARDS) for (const said of some(voiced(phrase), 5)) decided('да/нет: согласие', said, card, 'yes')
  }

  // «Запиши» — согласие только с записью; на переносе, отмене, отметке и задаче это новая команда
  const book = ['запиши', 'записать', 'записывай', 'записываем', 'запишите', 'запишем', 'да, запиши', 'да, записывай', 'да, записать',
    'всё верно, записывай', 'ну запиши', 'запиши, пожалуйста', 'хорошо, записывай', 'давай, запиши']
  for (const phrase of book) {
    for (const card of CARDS) {
      for (const said of voiced(phrase)) {
        if (card.kind === 'BOOK') decided('да/нет: «запиши» на карточке записи', said, card, 'yes')
        // «Хорошо, записывай» на отмене: и «да», и чужое слово — не согласие и не отказ
        else decided('да/нет: «запиши» на другой карточке', said, card, null)
      }
    }
  }
  for (const phrase of ['перенеси', 'переноси', 'да, перенеси', 'перенеси, пожалуйста']) {
    for (const card of CARDS) {
      for (const said of voiced(phrase)) {
        if (card.kind === 'RESCHEDULE') decided('да/нет: «перенеси» на карточке переноса', said, card, 'yes')
        else decided('да/нет: «перенеси» на другой карточке', said, card, null)
      }
    }
  }

  // Отказ
  const refuse = ['нет', 'нет, нет', 'нет-нет', 'не надо', 'не нужно', 'нет, не надо', 'нет, не нужно', 'передумал', 'передумала', 'нет, передумал',
    'жок', 'не', 'неа', 'не стоит', 'нет, спасибо', 'нет, пожалуйста', 'ну нет']
  for (const phrase of refuse) {
    for (const card of CARDS) for (const said of voiced(phrase)) decided('да/нет: отказ', said, card, 'no')
  }
  // «Отмена» — отказ везде, кроме вопроса «Отменить запись?»: там это согласие, и решает его сервер
  for (const phrase of ['отмена', 'отмени', 'отменить', 'отменяй', 'отмените']) {
    for (const card of CARDS) {
      for (const said of voiced(phrase)) {
        if (card.kind === 'CANCEL') decided('да/нет: «отмена» на карточке отмены', said, card, 'yes')
        else decided('да/нет: «отмена» на другой карточке', said, card, 'no')
      }
    }
  }
  for (const phrase of ['да, отмени', 'да, отменяй', 'отменяй, да', 'хорошо, отмени']) {
    for (const card of CARDS) {
      for (const said of voiced(phrase)) {
        if (card.kind === 'CANCEL') decided('да/нет: «отмена» на карточке отмены', said, card, 'yes')
        // «Да» и «отмени» сразу — непонятно: ни согласие, ни отказ
        else decided('да/нет: не ответ', said, card, null)
      }
    }
  }

  // Не ответ: поправка, вопрос, новая команда — даже если начинается с «да», «нет» или «запиши»
  const other = ['не так', 'не то', 'неправильно', 'неверно', 'не верно', 'это не то', 'ошибка', 'исправь', 'да нет', 'нет, давай', 'да или нет',
    'запиши на да', 'другое время', 'другой врач', 'не тот пациент', 'новый', 'новый пациент', 'без номера', 'на 16:00', 'в пятницу', 'на час',
    'давай на завтра', 'нет, на 16:00', 'да, только на 16:00', 'нет, к Садыковой', 'да, к Айгерим', 'нет записи на завтра?', 'да, а кто следующий',
    'хорошо, а на завтра?', 'не, запиши на пятницу', 'запиши ещё одного', 'отмени всё на завтра', 'сохрани заметку: кариес 36', 'давай другое время',
    'нет, не Маматов, а Асанов', 'да, запиши ещё Токтогулову на 16:00', 'записать на 15:00', 'запиши на завтра', 'ок, а кто следующий']
  for (const phrase of other) {
    for (const card of CARDS) for (const said of voiced(phrase)) decided('да/нет: не ответ', said, card, null)
  }
  for (const phrase of REQUESTS) {
    for (const lead of ['', 'да, ', 'нет, ', 'хорошо, ', 'ладно, ', 'давай, ', 'ок, ']) {
      decided('да/нет: вопрос или команда', lead + phrase, pick(CARDS), null)
    }
    decided('да/нет: вопрос или команда', `Альтрон, ${phrase}`, pick(CARDS), null)
    decided('да/нет: вопрос или команда', `${phrase}, да`, pick(CARDS), null)
  }

  // Любая смесь слов согласия, отказа и команд: приложение не говорит «да» там, где сервер не сказал бы «да», и «нет» —
  // где не сказал бы «нет»
  const salad = [...SERVER_YES, ...SERVER_BOOK, ...SERVER_MOVE, ...SERVER_CANCEL, ...SERVER_NO, ...SERVER_SOFT, 'не', 'надо', 'нужно', 'записывать',
    'отменять', 'переносить', 'это', 'то', 'неверно', 'неправильно', 'спасибо', 'ладно', 'стоп', 'хватит', 'всё']
  for (let i = 0; i < 40_000; i++) {
    const said = Array.from({ length: 1 + int(4) }, () => pick(salad)).join(pick([' ', ' ', ', ']))
    const card = pick(CARDS)
    const got = yesNo(said, card.text)
    const server = serverSays(stripWakeWord(said), card.kind)
    judge('да/нет: смесь слов против правил сервера', said, String(got), [got === null ? 'null' : String(server)], null, false, card.kind)
  }
  // Без карточки «запиши» — начало команды, а «да» подтверждать нечего: вреда нет, но и согласием это не считаем
  for (const phrase of book) judge('да/нет: «запиши» без карточки', phrase, String(yesNo(phrase)), ['null'], null)

  expect(failures('да/нет')).toEqual([])
}, 120_000)

test('«стоп»: разговор заканчивают только слова прощания целиком — не вопрос и не ответ на карточку', () => {
  const stops = ['стоп', 'хватит', 'спасибо', 'всё', 'всё, спасибо', 'спасибо, всё', 'пока', 'отбой', 'достаточно', 'на этом всё', 'до свидания',
    'больше ничего', 'ничего', 'спасибо, пока', 'спасибо, хватит', 'нет, спасибо', 'закончили', 'закончим', 'замолчи', 'тихо', 'выключись',
    'спасибо большое', 'большое спасибо', 'всё, хватит', 'всё, пока', 'понял, спасибо', 'поняла, спасибо', 'рахмат',
    'спасибо, до свидания', 'всё, достаточно', 'хватит, спасибо']
  for (const phrase of stops) {
    for (const said of voiced(phrase)) {
      judge('стоп: закончить разговор', said, String(isStopPhrase(said)), ['true'], 'false')
      // «Стоп» проверяется раньше ответа на карточку: слово прощания не должно съесть согласие
      for (const card of CARDS) {
        const eaten = isStopPhrase(said) && serverSays(stripWakeWord(said), card.kind) === 'yes'
        judge('стоп: прощание — не согласие с карточкой', said, eaten ? 'съело согласие' : 'нет', ['нет'], null, false, card.kind)
      }
    }
  }
  const go = ['спасибо, а что завтра', 'стоп-лист склада', 'пока не записывай', 'всё верно', 'всё правильно', 'хватит ли материала на неделю',
    'ничего не записывай', 'тихо сегодня в клинике?', 'больше ничего не надо записывать', 'пока что у меня завтра', 'на этом всё закончится?',
    'до свидания сказал пациент Маматов', 'спасибо, запиши Маматова на завтра', 'стоп, не того записал', 'хватит, отмени запись', 'всё, записывай',
    'достаточно ли времени на чистку', 'пока нет', 'спасибо, да', 'да, спасибо', 'хорошо, спасибо', 'ок, спасибо', 'спасибо, запиши', 'всё так',
    'пока запиши на завтра', 'ничего страшного, запиши на пятницу', 'отбой записи на завтра', 'закончили приём Маматова', 'да', 'нет', 'ага', 'давай',
    'запиши', 'не надо', 'отмена', 'подтверждаю', 'второй', 'на 15:00', 'наличными']
  for (const phrase of [...go, ...REQUESTS]) {
    for (const said of some(voiced(phrase), 6)) judge('стоп: не конец разговора', said, String(isStopPhrase(said)), ['false'], null)
  }
  for (const phrase of REQUESTS) {
    for (const lead of ['спасибо, ', 'всё, ', 'пока ', 'хватит, ', 'стоп, ']) {
      judge('стоп: не конец разговора', lead + phrase, String(isStopPhrase(lead + phrase)), ['false'], null)
    }
  }
  expect(failures('стоп')).toEqual([])
}, 120_000)

test('обращение «Альтрон»: имя в начале и в конце через запятую — не часть вопроса; внутри вопроса — часть', () => {
  const rests = [...ASKS.map((ask) => `${ask}?`), ...some(REQUESTS, 150), 'да', 'нет', 'спасибо', 'стоп', 'второй', 'на 15:00', 'Кто следующий?',
    'Запиши Маматова на завтра в 15:00.', 'а что завтра?', 'привет', 'ок']
  const names = ['Альтрон', 'альтрон', 'АЛЬТРОН', 'Ультрон', 'ультрон', 'Алтрон', 'алтрон', 'Altron', 'altron', 'Ultron']
  const leads = ['', 'Эй, ', 'эй ', 'Окей, ', 'окей ', 'Ок, ', 'Привет, ', 'привет ', 'Слушай, ', 'слушай ', 'Скажи, ', 'скажи ', '  ']
  const gaps = [', ', ' ', '! ', '. ', ': ', '? ', ',', ' — ', ', — ', '... ', ' - ', '!  ']
  for (const rest of rests) {
    for (const name of names) {
      for (const lead of some(leads, 4)) {
        for (const gap of some(gaps, 4)) {
          const said = `${lead}${name}${gap}${rest}`
          judge('обращение: в начале', said, stripWakeWord(said), [rest], null)
        }
      }
      // «Привет, Альтрон» — всё обращение целиком (так и в начале фразы): пусто, а не «привет»
      for (const end of /^(привет|ок)$/.test(rest) ? [] : ['', '?', '.', '!']) {
        const bare = rest.replace(/[.?!]$/, '')
        const said = `${bare}, ${name}${end}`
        judge('обращение: в конце через запятую', said, stripWakeWord(said), [`${bare}${end}`], null)
      }
    }
  }
  for (const name of names) {
    for (const lead of leads) {
      for (const end of ['', '.', '!', '?', ',', '...', ' ']) {
        const said = `${lead}${name}${end}`
        judge('обращение: одно имя', said, stripWakeWord(said), [''], null)
      }
    }
  }
  // Имя — то, о чём спрашивают, или часть другого слова; слова обращения без имени — обычные слова. «Альтрону…» и «Альтроном…»
  // в начале — обращение: так распознавание слышит «Альтрон, у…», а о нём самом в дательном падеже почти не спрашивают
  const about = ['Кто такой Альтрон?', 'Что умеет Альтрон', 'Как включить Альтрон?', 'Расскажи про Альтрон', 'Альтронов пришёл?',
    'Алтронбек записан на завтра?', 'Ультразвук завтра в 10:00',
    'альтернатива пломбе', 'ок, запиши Маматова на завтра', 'привет', 'эй, кто следующий', 'слушай, а что завтра', 'скажи, кто следующий',
    'окей', 'Почему тебя зовут Альтрон?', 'Это не Маматов, а Альтрон записывал', 'Где кнопка «Альтрон»?', 'запиши к врачу Алтронову']
  for (const phrase of [...about, ...REQUESTS, ...ASKS]) judge('обращение: имени нет или оно часть вопроса', phrase, stripWakeWord(phrase), [phrase], null)
  expect(failures('обращение')).toEqual([])
}, 120_000)

// ——— Выбор варианта голосом

type Person = { surname: string; forms: string[]; label: string; born: string; tail: string }

/** Падежи фамилии: «Маматов, Маматова, Маматову, Маматовым»; «Асанова, Асановой, Асанову»; «Ким» не склоняем. */
function person(surname: string, first: string, born: string, tail: string): Person {
  const forms = /(ов|ев|ин)$/.test(surname) ? [surname, `${surname}а`, `${surname}у`, `${surname}ым`]
    : /(ова|ева|ина)$/.test(surname) ? [surname, `${surname.slice(0, -1)}ой`, `${surname.slice(0, -1)}у`] : [surname]
  return { surname, forms, label: `${surname} ${first[0]}., ${born} г.р., …${tail}`, born, tail }
}

const PEOPLE = [person('Маматов', 'Бакыт', '1990', '45'), person('Токтогулова', 'Асель', '1985', '12'), person('Асанов', 'Болот', '1978', '07'),
  person('Асанова', 'Айгуль', '2001', '33'), person('Асанбеков', 'Нурлан', '1995', '61'), person('Жумабеков', 'Нурбек', '1969', '90'),
  person('Садыкова', 'Гульнара', '1992', '28'), person('Ким', 'Виктория', '1980', '54'), person('Абдыкадыров', 'Талант', '1988', '19'),
  person('Абдыкалыков', 'Эрмек', '1991', '40'), person('Маматкулов', 'Азамат', '1983', '76'), person('Касымов', 'Тилек', '1999', '02'),
  person('Касымбеков', 'Улан', '1975', '38'), person('Исакова', 'Жылдыз', '1994', '66')]
const byName = (surname: string) => PEOPLE.find((p) => p.surname === surname)!
/** Разные люди с похожим началом фамилии: назвали одного — второго выбирать нельзя. */
const LOOK_ALIKE: [string, string][] = [['Асанов', 'Асанбеков'], ['Маматов', 'Маматкулов'], ['Касымов', 'Касымбеков'], ['Абдыкадыров', 'Абдыкалыков'],
  ['Асанова', 'Асанбеков']]

const NTH = [
  ['первый', 'первая', 'первую', 'первым'], ['второй', 'вторая', 'вторую', 'вторым'], ['третий', 'третья', 'третью', 'третьим'],
  ['четвёртый', 'четвертый', 'четвёртая', 'четвёртую'], ['пятый', 'пятая', 'пятую', 'пятым'],
]
/** «Первое», «первого»: у людей и способов оплаты — номер; у кнопок со временем «на первое» — ещё и число месяца (спорно, не строим). */
const NTH_MORE = [['первое', 'первого'], ['второе', 'второго'], ['третье', 'третьего'], ['четвёртое', 'четвёртого'], ['пятое', 'пятого']]
const COUNT = [['один', '1'], ['два', '2'], ['три', '3'], ['четыре', '4'], ['пять', '5']]
const ROUND = ['{}', '{} вариант', 'пусть будет {}', 'давай {}', 'выбираю {}', 'ну {} пожалуйста', 'тогда {}', 'Альтрон, {}', '{}, Альтрон']

/** Номер варианта: порядковым словом — всегда; «два», «2» — только если кнопки не со временем («в два» — это час). */
function numbered(family: string, labels: string[], timed: boolean): void {
  for (let n = 0; n < 5; n++) {
    const want = [n < labels.length ? String(n) : '-1']
    for (const word of [...NTH[n]!, ...(timed ? [] : NTH_MORE[n]!)]) {
      for (const round of ROUND) {
        const said = round.replace('{}', word)
        judge(family, said, String(pickChoice(said, labels)), want, null, false, labels.join(' | '))
      }
    }
    for (const word of COUNT[n]!) {
      for (const said of [`номер ${word}`, `вариант ${word}`, `вариант номер ${word}`, `давай номер ${word}`]) {
        judge(family, said, String(pickChoice(said, labels)), want, null, false, labels.join(' | '))
      }
      for (const said of [word, `давай ${word}`, `пусть будет ${word}`]) {
        if (timed) judge('выбор: число у кнопок со временем — это час', said, String(pickChoice(said, labels)), ['-1'], null, false, labels.join(' | '))
        else judge(family, said, String(pickChoice(said, labels)), want, null, false, labels.join(' | '))
      }
    }
  }
}

type Slot = { day: string; time: string; doctor?: string }

const DOCTORS: Record<string, { label: string; brief: string; forms: string[] }> = {
  Садыкова: { label: 'Садыкова Айгерим', brief: 'Садыкова А.', forms: ['Садыкова', 'Садыковой', 'Садыкову', 'Айгерим', 'Садыкова Айгерим'] },
  Петров: { label: 'Петров Олег', brief: 'Петров О.', forms: ['Петров', 'Петрова', 'Петрову', 'Петровым', 'Олег', 'Олегу', 'Олега', 'Петров Олег'] },
  Жумабеков: { label: 'Жумабеков Нурлан', brief: 'Жумабеков Н.', forms: ['Жумабеков', 'Жумабекова', 'Жумабекову', 'Нурлан', 'Нурлану', 'Нурлана'] },
  Ким: { label: 'Ким Виктория', brief: 'Ким В.', forms: ['Ким', 'Виктория', 'Виктории', 'Викторию', 'Ким Виктория'] },
}

const slotLabel = (slot: Slot) => (slot.doctor ? `${DOCTORS[slot.doctor]!.brief} · ${slot.day} ${slot.time}` : `${slot.day} ${slot.time}`)
const SLOT_SETS: Slot[][] = [
  [{ day: 'завтра', time: '14:30' }, { day: 'завтра', time: '15:30' }, { day: 'завтра', time: '16:00' }],
  [{ day: 'сегодня', time: '15:00' }, { day: 'сегодня', time: '16:00' }, { day: 'завтра', time: '09:00' }, { day: 'завтра', time: '09:05' },
    { day: 'пт 25 дек', time: '10:30' }],
  // Одно время в разные дни
  [{ day: 'сегодня', time: '15:00' }, { day: 'завтра', time: '15:00' }, { day: 'пт 25 дек', time: '15:00' }],
  [{ day: 'пт 25 дек', time: '09:00' }, { day: 'пт 25 дек', time: '16:30' }, { day: 'сб 26 дек', time: '10:00' }, { day: 'пн 28 дек', time: '11:30' }],
  // «Врач · время»: врач ещё не выбран
  [{ day: 'завтра', time: '10:00', doctor: 'Садыкова' }, { day: 'завтра', time: '10:00', doctor: 'Петров' },
    { day: 'завтра', time: '11:30', doctor: 'Жумабеков' }],
  [{ day: 'сегодня', time: '16:30', doctor: 'Ким' }, { day: 'завтра', time: '09:00', doctor: 'Ким' }, { day: 'завтра', time: '09:00', doctor: 'Петров' },
    { day: 'ср 30 дек', time: '14:30', doctor: 'Садыкова' }],
  [{ day: 'завтра', time: '09:00' }, { day: 'завтра', time: '09:05' }, { day: 'завтра', time: '10:00' }, { day: 'завтра', time: '10:30' },
    { day: 'завтра', time: '15:00' }, { day: 'завтра', time: '15:30' }],
]
const TIMES = ['09:00', '09:05', '10:00', '10:30', '11:30', '14:30', '15:00', '15:30', '16:00', '16:30', '12:00', '17:00', '09:30', '08:00']
/** Как время говорят без цифр с двоеточием: час без минут, словами, «15 30» — так его слышит распознавание. */
const SAID_TIME: Record<string, string[]> = {
  '09:00': ['в 9', 'на 9', 'в девять', 'в девять утра', 'на девять', '9 часов', '9 00', 'в 9 00', 'девять ноль ноль'],
  '09:05': ['9 05', 'в 9 05', 'девять ноль пять', 'пять минут десятого'],
  '10:00': ['в 10', 'на 10', 'в десять', 'на десять утра', '10 часов', '10 00', 'десять ноль ноль'],
  '10:30': ['10 30', 'в 10 30', 'десять тридцать', 'пол-одиннадцатого', 'в половине одиннадцатого', 'пол одиннадцатого'],
  '11:30': ['11 30', 'одиннадцать тридцать', 'полдвенадцатого', 'в половине двенадцатого'],
  '14:30': ['14 30', 'в 14 30', 'два тридцать', 'четырнадцать тридцать', 'полтретьего', 'в половине третьего'],
  '15:00': ['в 15', 'на 15', 'в три', 'в три часа', 'на три', '15 часов', '15 00', 'пятнадцать ноль ноль', 'в три дня'],
  '15:30': ['15 30', 'в 15 30', 'три тридцать', 'пятнадцать тридцать', 'полчетвёртого', 'в половине четвёртого'],
  '16:00': ['в 16', 'на 16', 'в четыре', 'на четыре часа', '16 часов', '16 00', 'шестнадцать ноль ноль'],
  '16:30': ['16 30', 'четыре тридцать', 'шестнадцать тридцать', 'полпятого', 'в половине пятого'],
}
const SAID_DAY: Record<string, string[]> = {
  сегодня: ['сегодня', 'на сегодня'], завтра: ['завтра', 'на завтра'], 'пт 25 дек': ['в пятницу', '25 декабря', '25-го', 'на пятницу'],
  'сб 26 дек': ['в субботу', '26 декабря', '26-го'], 'пн 28 дек': ['в понедельник', '28 декабря'], 'ср 30 дек': ['в среду', '30 декабря', '30-го'],
}
const METHODS = ['💵 Наличные', '📲 Перевод', '💳 Карта']
const SAID_METHOD = [['наличные', 'наличными', 'наличка', 'наличкой', 'нал', 'налом', 'оплата наличными', 'кэш'],
  ['перевод', 'переводом', 'по переводу', 'перевели', 'мбанк', 'оплата переводом'], ['карта', 'картой', 'по карте', 'карточкой', 'оплата картой']]
const VISIT = ['☑️ Пришёл', '☑️ Оплата 1 500 сом, наличные', '⬜ Заметка к приёму', '⬜ Контроль через 6 мес', '💵 Наличные ✓', '📲 Перевод', '💳 Карта']
const AROUND = ['{}', 'давай {}', 'тогда {}', 'пусть будет {}', '{} пожалуйста', 'Альтрон, {}', '{}, Альтрон', 'ну {}']

test('выбор варианта голосом: названный вариант или никакой — и никогда не соседний', () => {
  const picked = (said: string, labels: string[]) => String(pickChoice(said, labels))

  // Кнопки со временем
  for (const slots of SLOT_SETS) {
    const labels = slots.map(slotLabel)
    const about = labels.join(' | ')
    numbered('выбор: номер варианта', labels, true)
    slots.forEach((slot, i) => {
      const sameTime = slots.filter((s) => s.time === slot.time).length === 1
      const short = slot.time.replace(/^0/, '')
      for (const time of [slot.time, short, slot.time.replace(':', '.'), short.replace(':', '.')]) {
        for (const round of ['{}', 'в {}', 'на {}', 'давай на {}', 'тогда в {}', 'пусть будет {}', '{} пожалуйста', 'Альтрон, в {}', 'на {}, Альтрон']) {
          const said = round.replace('{}', time)
          // Время есть в двух кнопках (разные дни или врачи) — день не угадываем
          judge('выбор: время цифрами', said, picked(said, labels), [sameTime ? String(i) : '-1'], sameTime ? '-1' : null, false, about)
        }
        for (const day of SAID_DAY[slot.day]!) {
          const same = slots.filter((s) => s.time === slot.time && s.day === slot.day).length === 1
          for (const said of [`${day} в ${time}`, `${day} ${time}`, `${day} на ${time}`, `давай ${day} в ${time}`]) {
            judge('выбор: день и время', said, picked(said, labels), [same ? String(i) : '-1'], same ? '-1' : null, false, about)
          }
        }
        if (slot.doctor) {
          const same = slots.filter((s) => s.time === slot.time && s.doctor === slot.doctor).length === 1
          for (const form of DOCTORS[slot.doctor]!.forms) {
            for (const said of [`к ${form} на ${time}`, `${form} ${time}`, `${form} в ${time}`]) {
              judge('выбор: врач и время', said, picked(said, labels), [same ? String(i) : '-1'], same ? '-1' : null, false, about)
            }
          }
        }
      }
      for (const said of SAID_TIME[slot.time] ?? []) {
        judge('выбор: время без минут и словами', said, picked(said, labels), [sameTime ? String(i) : '-1'], sameTime ? '-1' : null, true, about)
      }
      // Назвали только день — кнопка, если в этот день она одна
      const sameDay = slots.filter((s) => s.day === slot.day).length === 1
      for (const said of slot.day === 'сегодня' || slot.day === 'завтра' ? [slot.day, `на ${slot.day}`, `давай ${slot.day}`] : []) {
        judge('выбор: только день', said, picked(said, labels), [sameDay ? String(i) : '-1'], sameDay ? '-1' : null, false, about)
      }
    })
    // Время, которого среди кнопок нет: не ближайшая кнопка, а вопрос серверу
    for (const time of TIMES.filter((t) => slots.every((s) => s.time !== t))) {
      for (const said of [time, `в ${time}`, `на ${time.replace(/^0/, '')}`, `тогда в ${time}`, `завтра в ${time}`, ...(SAID_TIME[time] ?? [])]) {
        judge('выбор: времени нет среди кнопок', said, picked(said, labels), ['-1'], null, false, about)
      }
    }
    for (const said of REQUESTS) judge('выбор: новый вопрос', said, picked(said, labels), ['-1'], null, false, about)
  }

  // Часть дня: «Утром · 10:30» — час выбрал сервер. Другую часть, другой час, «в любое время» тоже решает он
  const partSets = [['Утром · 10:30', 'Днём · 14:00', 'Вечером · 18:00'], ['Днём · 13:30', 'Вечером · 17:30'], ['Утром · 09:00', 'Вечером · 19:00'], ['Вечером · 18:30']]
  const saidPart: Record<string, string[]> = { утром: ['утром', 'утро', 'на утро'], днём: ['днём', 'днем'], вечером: ['вечером', 'вечер', 'на вечер'] }
  for (const labels of partSets) {
    const about = labels.join(' | ')
    numbered('выбор: номер варианта', labels, true)
    for (const [part, forms] of Object.entries(saidPart)) {
      const i = labels.findIndex((l) => l.toLowerCase().startsWith(part))
      for (const form of forms) {
        for (const round of AROUND) {
          const said = round.replace('{}', form)
          judge('выбор: часть дня', said, picked(said, labels), [String(i)], '-1', false, about)
        }
        for (const said of [`${form} пораньше`, `не ${form}`, `${form} в 11`, `послезавтра ${form}`, `${form} к Садыковой`]) {
          judge('выбор: часть дня с уточнением — серверу', said, picked(said, labels), ['-1'], null, false, about)
        }
      }
    }
    for (const said of [...REQUESTS, 'в любое время', 'без разницы', 'когда свободнее', 'с утра', 'после обеда', 'до обеда', 'пораньше', 'в 11', 'в 16:45', 'завтра']) {
      judge('выбор: новый вопрос', said, picked(said, labels), ['-1'], null, false, about)
    }
  }

  // Пациенты: «Маматов Б., 1990 г.р., …45»
  const groups = [...Array.from({ length: 120 }, () => some(PEOPLE, 2 + int(4))), ...LOOK_ALIKE.map((pair) => pair.map(byName)),
    [byName('Асанов'), byName('Асанова')], [byName('Маматов'), { ...person('Маматов', 'Болот', '1985', '12') }]]
  for (const group of groups) {
    for (const extra of [[], ['➕ Новый'], ['Без пациента']]) {
      const labels = [...group.map((p) => p.label), ...extra]
      const about = labels.join(' | ')
      if (extra.length === 0) numbered('выбор: номер варианта', labels, false)
      group.forEach((p, i) => {
        for (const form of p.forms) {
          // Кого так могли назвать: «Асанова» — и Асанова, и «запиши Асанова»
          const meant = group.filter((other) => other.forms.includes(form))
          for (const round of AROUND) {
            const said = round.replace('{}', form)
            judge('выбор: фамилия в падеже', said, picked(said, labels), [meant.length === 1 ? String(i) : '-1'], meant.length === 1 ? '-1' : null, false,
              about)
          }
        }
        const oneYear = group.filter((other) => other.born === p.born).length === 1
        judge('выбор: год рождения', p.born, picked(p.born, labels), [oneYear ? String(i) : '-1'], oneYear ? '-1' : null, false, about)
      })
      // Человека с похожей фамилией среди кнопок нет: назвали его — не выбираем похожего
      for (const [a, b] of [...LOOK_ALIKE, ...LOOK_ALIKE.map(([x, y]) => [y, x] as [string, string])]) {
        // «Асанов» и «Асанова» — одна фамилия: есть на кнопках один — назвать могли и его («Асановой» — оговорка в падеже)
        const family = (surname: string) => surname.replace(/а$/, '')
        if (group.some((p) => family(p.surname) === family(a)) || !group.some((p) => p.surname === b)) continue
        for (const form of byName(a).forms) {
          // «Асанов» и «Асанова» — одна фамилия: она сама среди кнопок, значит, назвать могли её
          if (group.some((p) => p.forms.includes(form))) continue
          for (const round of AROUND) {
            const said = round.replace('{}', form)
            judge('выбор: похожая фамилия — другой человек', said, picked(said, labels), ['-1'], null, false, about)
          }
        }
      }
      for (const said of some(REQUESTS, 40)) judge('выбор: новый вопрос', said, picked(said, labels), ['-1'], null, false, about)
    }
  }
  expect(picked('новый', ['➕ Новый', '🦷 Маматов Б., 1990 г.р., …45'])).toBe('0')
  expect(picked('без пациента', ['Маматов Б., 1990 г.р., …45', 'Без пациента'])).toBe('1')
  expect(picked('без номера', ['Без номера'])).toBe('0')

  // Врачи: «Садыкова Айгерим»
  const doctors = Object.values(DOCTORS)
  for (const count of [2, 3, 4]) {
    for (let round = 0; round < 6; round++) {
      const group = some(doctors, count)
      const labels = group.map((d) => d.label)
      numbered('выбор: номер варианта', labels, false)
      group.forEach((d, i) => {
        for (const form of d.forms) {
          for (const said of [form, `к ${form}`, `у ${form}`, `давай к ${form}`, `доктор ${form}`, `к врачу ${form}`, `${form} пожалуйста`]) {
            judge('выбор: врач', said, picked(said, labels), [String(i)], '-1', false, labels.join(' | '))
          }
        }
      })
      for (const said of some(REQUESTS, 60)) judge('выбор: новый вопрос', said, picked(said, labels), ['-1'], null, false, labels.join(' | '))
    }
  }

  // Способ оплаты: «Как оплатили 1 500 сом?»
  numbered('выбор: номер варианта', METHODS, false)
  SAID_METHOD.forEach((forms, i) => {
    for (const form of forms) {
      for (const round of AROUND) {
        const said = round.replace('{}', form)
        judge('выбор: способ оплаты', said, picked(said, METHODS), [String(i)], '-1', false, METHODS.join(' | '))
      }
    }
  })
  for (const said of [...REQUESTS, '1500', '1 500', '500 сом', 'полторы тысячи', 'оплатили 2000', 'не оплатили', 'без оплаты', 'потом оплатит']) {
    judge('выбор: новый вопрос', said, picked(said, METHODS), ['-1'], null, false, METHODS.join(' | '))
  }

  // Итог приёма: шаги-галочки и способ оплаты
  const steps: [string, number][] = [['пришёл', 0], ['пришел', 0], ['оплата', 1], ['оплату', 1], ['заметка', 2], ['заметку', 2], ['контроль', 3],
    ['перевод', 5], ['переводом', 5], ['карта', 6], ['картой', 6], ['наличными', 4], ['наличные', 4]]
  for (const [form, i] of steps) {
    for (const round of AROUND) {
      const said = round.replace('{}', form)
      judge('выбор: итог приёма', said, picked(said, VISIT), [String(i)], '-1', false, VISIT.join(' | '))
    }
  }
  // Сумма и срок — поправка к приёму, а не нажатие галочки: «1 500» не должно снять оплату
  for (const amount of ['500', '1 500', '1500', '1500 сом', '1 500 сом', '2000', '2 000 сом', 'оплата 2000', 'оплата 2 000 сом', '3500 наличными',
    'оплатил 500', 'без оплаты', 'оплаты не было', 'контроль через 2 недели', 'контроль через 3 месяца', 'через 6 месяцев', 'заметка: кариес 36',
    'пломба 36, 3500 наличными', 'не пришёл']) {
    for (const round of ['{}', 'Альтрон, {}', 'тогда {}']) {
      const said = round.replace('{}', amount)
      judge('выбор: сумма и срок — не галочка', said, picked(said, VISIT), ['-1'], null, false, VISIT.join(' | '))
    }
  }
  for (const said of REQUESTS) judge('выбор: новый вопрос', said, picked(said, VISIT), ['-1'], null, false, VISIT.join(' | '))

  // Слова ответа на карточку и прощания — не название кнопки
  for (const said of ['да', 'нет', 'спасибо', 'стоп', 'не так', 'другое время', 'отмена', 'запиши', '']) {
    for (const labels of [SLOT_SETS[0]!.map(slotLabel), METHODS, VISIT, [PEOPLE[0]!.label, PEOPLE[1]!.label]]) {
      judge('выбор: новый вопрос', said, picked(said, labels), ['-1'], null, false, labels.join(' | '))
    }
  }
  expect(failures('выбор')).toEqual([])
}, 120_000)

// ——— Текст для речи: ответы помощника, как их пишет сервер

type Answer = { family: string; text: string; heard: string[]; hidden: string[] }

const SURNAMES = ['Маматов', 'Токтогулова', 'Асанов', 'Садыкова', 'Жумабеков', 'Ким', 'Абдыкадыров', 'Исакова', 'Орозбеков', 'Турсунова']
const LETTERS = 'АБВГДЖКМНОСТЭ'
const SERVICES = ['Лечение кариеса', 'Профессиональная чистка', 'Консультация', 'Удаление зуба', 'Установка коронки', 'Отбеливание']
const STAFF = ['Садыкова Айгерим', 'Петров Олег', 'Жумабеков Нурлан', 'Ким Виктория']
const MARKS: [string, string][] = [['✅', 'подтвердил'], ['❔', 'не подтвердил'], ['📝', 'заявка'], ['🔄', 'просит перенос'], ['✔️', 'состоялся'],
  ['🚫', 'неявка'], ['⏳', 'не отмечен']]
const LEGEND = MARKS.map(([mark, word]) => `${mark} ${word}`).join(' · ')
const DAYS_SHOWN: [string, string][] = [['сегодня', 'сегодня'], ['завтра', 'завтра'], ['пт 25 дек', 'пятница, 25 декабря'],
  ['ср 6 янв', 'среда, 6 января'], ['вс 3 мая', 'воскресенье, 3 мая'], ['чт 11 февр', 'четверг, 11 февраля'], ['вт 15 сент', 'вторник, 15 сентября'],
  ['пн 2 нояб', 'понедельник, 2 ноября']]
const SUMS = [250, 500, 1500, 3500, 12000, 45500, 125000, 1250000]
const PHONES = ['+996 700 000 001', '0700 000 002', '+996 (700) 00-00-03', '0700000004', '996700000005', '+996700000006', '0 700 00 00 07']

const clock = () => `${String(8 + int(12)).padStart(2, '0')}:${pick(['00', '05', '15', '30', '45'])}`
const aloud = (time: string) => time.replace(/^0/, '')
const brief = () => `${pick(SURNAMES)} ${pick([...LETTERS])}.`
const initials = () => `${pick([...LETTERS])}. ${pick([...LETTERS])}.`
/** «12 500»: обычный, неразрывный или узкий пробел между тысячами. */
const sum = (n: number, gap = pick([' ', ' ', '\u00A0', '\u202F'])) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, gap)

/** Ответы помощника по образцам сервера; {@code heard} — что обязано прозвучать, {@code hidden} — цифры, которым звучать нельзя. */
function answers(): Answer[] {
  const out: Answer[] = []
  const add = (family: string, text: string, heard: string[] = [], hidden: string[] = []) => out.push({ family, text, heard, hidden })
  for (let i = 0; i < 600; i++) {
    // Расписание на день: значки состояния и подпись к ним
    const [day, daySaid] = pick(DAYS_SHOWN)
    const rows = Array.from({ length: 1 + int(i % 10 === 0 ? 25 : 8) }, () => ({ time: clock(), mark: pick(MARKS), who: initials(), service: pick(SERVICES) }))
    const doctor = pick(STAFF)
    add('речь: расписание', `📅 ${day[0]!.toUpperCase()}${day.slice(1)} — ${doctor}\n`
      + `${rows.map((r) => `${r.time} · ${pick([`${r.service} · `, ''])}${r.who} ${r.mark[0]}`).join('\n')}\n${LEGEND}`,
    [doctor, daySaid.split(',')[0]!.slice(1), ...rows.flatMap((r) => [aloud(r.time), r.mark[1]])])
    add('речь: расписание', `📅 *Мой день*\n${rows.map((r) => `• ${r.time} — ${brief()} · ${r.service}`).join('\n')}\n\n`
      + `🕒 Свободно ${day}: ${rows.map((r) => r.time).join(', ')}`, ['Мой день', 'Свободно', ...rows.map((r) => aloud(r.time))])

    // Свободное время
    const free = Array.from({ length: 1 + int(9) }, clock)
    add('речь: свободное время', `🕒 Свободно ${day} у ${pick(['Садыковой А.', 'Петрова О.', 'Жумабекова Н.'])}: ${free.join(', ')}`,
      ['Свободно', ...free.map(aloud)])
    add('речь: свободное время', `Свободного времени на ${day} нет. Ближайшее — ${pick(DAYS_SHOWN)[0]}: ${free.slice(0, 3).join(', ')}.`,
      free.slice(0, 3).map(aloud))

    // Деньги и приёмы за срок
    const [a, b, c] = [pick(SUMS), pick(SUMS), pick(SUMS)]
    const term = pick(['за сегодня', 'за неделю (пн 21 дек — сегодня)', 'за ноябрь', 'за ноябрь 2025', 'за 2025 год', 'за вчера', 'за месяц (1 дек — сегодня)'])
    add('речь: деньги', `💰 ${pick(['Выручка', 'Моя выручка'])} ${term}:\n• по приёмам: ${sum(a)} сом — оплачено приёмов: ${1 + int(60)}\n`
      + `• в кассу пришло: ${sum(b)} сом\n• за такой же срок раньше: ${sum(c)} сом — теперь ${pick(['больше', 'меньше'])} на ${1 + int(90)}%\n`
      + `⚠️ Приёмов без отметки оплаты: ${1 + int(9)}`, ['выручка', `${a} сом`, `${b} сом`, `${c} сом`, 'процент'])
    add('речь: приёмы', `📊 Приёмы ${term}, ${pick(['Садыкова А.', 'Петров О.'])}:\n• состоялось: ${int(200)} — разных пациентов: ${int(150)}\n`
      + `• неявок: ${int(20)}\n• отмен: ${int(20)}\n⏳ не отмечено, пришёл ли пациент: ${1 + int(5)}`, ['Приёмы', 'состоялось', 'неявок', 'отмен'])

    // О пациенте и должники
    const who = brief()
    const phone = pick(PHONES)
    add('речь: пациент', pick([`💳 ${who} — долг ${sum(a)} сом.`, `${who} — долга нет.`, `📅 ${who} — запись ${day}, ${free[0]}, ${pick(STAFF)}.`,
      `${who} — сейчас не записан(а).`, `${who} — последний приём ${pick(DAYS_SHOWN)[0]}, ${pick(SERVICES)}.`]), [who.split(' ')[0]!])
    add('речь: пациент', pick([`📞 Телефон ${who}: ${phone}`, `${who}, тел. ${phone} — запись ${day}, ${free[0]}.`,
      `Позвонить: ${who} · ${phone} · долг ${sum(a)} сом`]), [who.split(' ')[0]!, 'номер на экране'], [phone.replace(/\D/g, '')])
    const debts = Array.from({ length: 1 + int(6) }, () => ({ who: brief(), owes: pick(SUMS) }))
    add('речь: должники', `💳 Должники: ${debts.length}\n${debts.map((d) => `• ${d.who} — ${sum(d.owes)} сом`).join('\n')}\n`
      + `Всего: ${sum(debts.reduce((total, d) => total + d.owes, 0))} сом`, ['Должники', ...debts.map((d) => `${d.owes} сом`)])

    // Карточки «что сделаю» и ответы после «Да»
    const from = clock()
    const to = clock()
    add('речь: карточки', pick([
      `📅 Записать?\n🦷 ${who}\n🧑‍⚕️ Врач: ${doctor}\n🕒 ${day}, ${from}–${to} (${pick(['30 мин', '1 час', '1 час 30 мин', '2 часа'])})\n💉 ${pick(SERVICES)}`,
      `📅 Записать?\n🦷 ${who} — новый пациент, ${pick(['без номера', 'номер …0001'])}\n🧑‍⚕️ Врач: ${doctor}\n🕒 ${day}, ${from}–${to} (1 час)\n`
        + '⚠️ Вне часов работы врача.',
      `🔄 Перенести запись?\n🦷 ${who} · ${doctor}\nБыло: ${pick(DAYS_SHOWN)[0]}, ${from}–${to}\nСтанет: ${day}, ${from}–${to} (1 час)`,
      `✖ Отменить запись?\n🦷 ${who} · ${day}, ${from} · ${pick(SERVICES)} · ${doctor}`,
      `✔️ Отметить «Пришёл»?\n🦷 ${who} · ${day}, ${from} · ${doctor}`,
      `🚫 Отметить «Неявка»?\n🦷 ${who} · ${day}, ${from} · ${doctor}`,
      `📝 Создать задачу?\n«Позвонить в лабораторию насчёт коронки»\n⏰ Срок: ${day}, ${from}\n👤 Исполнитель: вы\n🦷 Пациент: ${who}`,
      `🦷 Итог приёма: ${who} · ${day}, ${from} · ${doctor}\nОтметьте галочками, что сделать, и нажмите «✅ Да».\n`
        + '💵 Способ оплаты не назван — поставил «наличные», поменять — кнопкой ниже.\nЗубную формулу и план лечения бот не меняет — это в медкарте.',
    ]) + pick(['', '\nПодтвердить? Скажите «да» или «нет».']), [who.split(' ')[0]!, aloud(from)])
    add('речь: готово', pick([`✅ Записал: ${who}, ${day}, ${from} — ${pick(['Садыкова А.', 'Петров О.'])}`, `✅ Перенёс: ${who} — ${day}, ${from}`,
      `✅ Запись отменена: ${who}, ${day}, ${from}`, '✅ Задача создана: «Позвонить в лабораторию».', '✖ Отменил — ничего не сделал.',
      `✅ Состоялся — отмечено.\n💰 Оплата ${sum(a)} сом, наличные — принята.\n📝 Заметка сохранена.`]), [])
    add('речь: выбор', pick([`Нашёл несколько пациентов «${who.split(' ')[0]}» — кого?\nВарианты: первый — ${who}, 1990 г.р., …45; второй — ${brief()}, `
      + '1985 г.р., …12. Назовите вариант.', `На какое время?\nЗавтра: ${free.slice(0, 4).join(', ')} и ${free[0]}. Назовите время.`,
    `Как оплатили ${sum(a)} сом?\nВарианты: первый — Наличные; второй — Перевод; третий — Карта. Назовите вариант.`]), [])

    // Справка: разметка, ссылки, почта, телефон
    add('речь: справка с разметкой', pick([
      `Чтобы принять оплату, откройте **Касса → Принять оплату**. Подробнее: https://tish.kg/guide#kassa. Не получится — напишите на `
        + `support@tish.kg или позвоните ${phone}.`,
      `### Как записать пациента\n1. Откройте *Расписание*.\n2. Нажмите на свободное время.\n3. Выберите пациента и услугу.\n\n`
        + 'Подробнее — в [руководстве](https://tish.kg/guide#schedule).',
      `Войдите на tish.kg/login и откройте «Клиника» → «Ссылка для пациентов». Ссылка вида tish.kg/c/ulybka — её можно отправить в WhatsApp.`,
      `- Tish AI отвечает на вопросы о программе\n- CRM: расписание, касса, склад\n- Экспорт в Excel и PDF\n- SMS и Telegram — напоминания`,
      `Скидка 10% действует до 31 дек. Доплата +15 мин — 500 сом, т. е. всего ${sum(a)} сом за ${pick(['2 ч', '1,5 ч', '45 мин'])}.`,
      `Поддержка: www.tish.kg/help, почта help@tish.kg, тел. ${phone} (с 09:00–18:00).`,
    ]), [], [phone.replace(/\D/g, '')])
    add('речь: протокол', `📋 ЛЕЧЕНИЕ ${pick(['ГИНГИВИТА', 'ПУЛЬПИТА', 'КАРИЕСА ДЕНТИНА'])}\nКлинический протокол МЗ КР № ${100 + int(900)} от `
      + `${pick(['11.06.2012', '03.02.2020', '25.12.2017'])}.\nДиагноз по МКБ: K05.1. Обследование: ОПГ и КЛКТ по показаниям.\n`
      + `Контроль через ${pick(['2 нед', '1 мес', '6 мес', '10 дн.'])}`, ['Минздрава Кыргызстана', 'года'])
    add('речь: ссылка и погода', pick([`🔗 Ссылка для записи: https://tish.kg/c/${pick(['ulybka', 'dent-plus', 'smile_kg'])}\nQR-код — в «Клиника» → `
      + '«Ссылка для пациентов».', `🌤 Бишкек, ${day}: днём до ${1 + int(30)} градусов, ночью до ${1 + int(15)} мороза, без осадков.`,
    'Погоду сейчас узнать не получилось: сервис прогноза не ответил. Спросите чуть позже.']), [])
  }
  return out
}

const EMOJI_LEFT = /\p{Extended_Pictographic}|\p{Regional_Indicator}|\p{Emoji_Modifier}|\u200D|\uFE0F|\u20E3/u
const LINK_LEFT = /https?:|www\.|[\p{L}\p{N}-]\.(?:kg|com|ru|org|net|me|io)(?![a-z])|@/iu
const SPLIT_NUMBER = /\d[ \u00A0\u202F]\d{3}(?!\d)/
const UNTIDY = /[*_`#|[\]]|\s[.,!?;:]|\s{2}|^\s|\s$|\.\.|,\.|,,|, ,/

/** Что в тексте для речи не так; пусто — всё в порядке. */
function flaws(spoken: string, whole: string, answer: Answer, limit: number): string[] {
  const out: string[] = []
  if (spoken.length > limit) out.push(`длиннее ${limit}`)
  if (!spoken) out.push('пусто')
  if (EMOJI_LEFT.test(spoken)) out.push('эмодзи')
  if (LINK_LEFT.test(spoken)) out.push('ссылка или почта')
  const digits = spoken.replace(/\D/g, '')
  if (answer.hidden.some((secret) => digits.includes(secret))) out.push('цифры телефона')
  if (SPLIT_NUMBER.test(spoken)) out.push('число по частям')
  if (UNTIDY.test(spoken)) out.push('разметка или лишние пробелы')
  if (!/[.!?…:;,)]$/.test(spoken)) out.push('нет знака в конце')
  if (spoken === whole) {
    for (const word of answer.heard) if (!spoken.toLowerCase().includes(word.toLowerCase())) out.push(`не прозвучало «${word}»`)
    if (speakable(spoken, 100_000) !== spoken) out.push('повторная чистка меняет текст')
  } else if (!spoken.endsWith(` ${REST_ON_SCREEN}`)) out.push('обрезан без «Остальное — на экране»')
  else if (!whole.startsWith(spoken.slice(0, -REST_ON_SCREEN.length - 1).replace(/…$/, ''))) out.push('обрезан не с начала')
  return out
}

test('текст для речи: без эмодзи, ссылок, телефонов и разметки, число — одним числом, не длиннее предела, не пусто', () => {
  for (const answer of answers()) {
    const whole = speakable(answer.text, 100_000)
    for (const limit of [100_000, 600, 250, 120]) {
      const spoken = speakable(answer.text, limit)
      judge(answer.family, `${limit}: ${answer.text}`, flaws(spoken, whole, answer, limit).join('; ') || 'чисто', ['чисто'], null, false, spoken)
    }
  }
  // Числа, которые стоят рядом, но не одно число: год и сумма, время и сумма
  const apart: [string, string][] = [['За ноябрь 2025: 125 000 сом', '2025: 125000 сом'], ['В 10:00 150 сом, в 11:00 250 сом', '10:00 150 сом'],
    ['Приказ № 327 от 11.06.2012 500 страниц', '2012 года 500'], ['В 2026 году 150 приёмов', '2026 году 150'],
    ['Итого за 2025 год: 1 250 000 сом', '1250000 сом'], ['Зуб 36: 3 500 сом, зуб 46: 12 000 сом', 'Зуб 36: 3500 сом, зуб 46: 12000 сом']]
  for (const [text, want] of apart) {
    const spoken = speakable(text)
    judge('речь: числа рядом — не одно число', text, spoken.includes(want) ? 'чисто' : spoken, ['чисто'], null)
  }
  // Пустое остаётся пустым, значок без слов — тоже
  for (const nothing of ['', '   ', '\n\n', '🦷', '✅ ✅', '***', '—']) {
    judge('речь: нечего сказать', `«${nothing}»`, speakable(nothing).replace(/[.\s]/g, ''), ['', '—'], null)
  }
  expect(failures('речь')).toEqual([])
}, 240_000)
