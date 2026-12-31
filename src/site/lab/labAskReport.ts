import type { Schemas } from '../../api/client'
import { addDays, dateOf, somText } from '../../lib/time'
import { translator, type LinkLang } from '../linkPage'
import type { AskAnswer, AskWorld } from './labAsk'
import { doText } from './labAskDoTexts'
import { gramsIn } from './labAskRecipe'
import { askText } from './labAskTexts'
import { closest, kindIn, plain } from './labAskWords'
import { moneyText } from './labMoneyTexts'
import { change, monthBefore, reportText, type Period, type Report } from './labReportTexts'
import { reworkText } from './labReworkTexts'
import { clock } from './labShiftTexts'
import { techHref } from './labRoute'
import { monthText } from './labTeamTexts'

/** «Альтрон» лаборатории — по отчётам: «прибыль за октябрь», «кто больше всех сделал», «почему переделки». Цифры считает сервер, как в «Отчётах». */

const TEXTS = {
  ru: {
    all: 'Получено {got}, техникам {techs}, расходы {spent}. Осталось {left}.', noDays: 'По дням сданное не считаю.', average: '{period}: в среднем {som} за заказ. Сдано работ — {n}.', compareSpent: '{period}: расходы {som}, раньше было {before}.', compareLeft: '{period}: осталось {som}, раньше было {before}. Получено {got}, техникам {techs}, расходы {spent}.', dueNow: 'К выплате сейчас — {som}.', paidInCard: 'Сколько выдали — в карточке, в «Выплатах».',
    profit: '{period}: получено {got}, техникам {techs}, расходы {spent}. Осталось {left}.', got: '{period}: получено {som}{was}.', spent: '{period}: расходы {som}.', wages: '{period}: техникам начислено {som}. Сколько осталось выплатить — спросите «Сколько мы должны техникам».', done: '{period}: сдано работ — {n}, на {som}.',
    techs: '{period}: {list}.', tech: '{who}, {period}: сдано единиц — {units}, начислено {som}, вовремя — {on} из {all}.', techRow: '{who} — {units} ед., {som}', techNone: '{who}, {period}: сданных работ нет.',
    works: '{period}, чаще всего: {list}.', kindNone: '{period}: {name} — таких работ не сдавали.', workRow: '{name} — {n}', kind: '{period}: {name} — {n}, на {som}.', clinics: '{period}, по сумме работ: {list}.', clinicRow: '{name} — {som}',
    clinic: '{name}, {period}: работ — {n}, на {som}, получено {got}.', clinicTish: '{name}, {period}: работ — {n}, на {som}.', none: '{period}: сданных работ нет.',
    rework: '{period}: переделок — {n}{lab}.{why}{cost}', reworkNone: '{period}: переделок нет.', byLab: ', по нашей вине — {n}', why: ' Причины: {list}.', cost: ' Обошлись в {som}.',
    compare: '{period}: получено {som}{pct}. Сдано работ — {n}, раньше было {before}.', was: ', раньше было {som}', up: ' (на {n}% больше прошлого)', down: ' (на {n}% меньше прошлого)', noReason: 'причина не указана',
    today: 'Сегодня', yesterday: 'Вчера', week: 'За 7 дней', weekNow: 'На этой неделе', weekPrev: 'На прошлой неделе',
    cashGot: '{period}: получено {som} ({list}).', cashGotNone: '{period}: оплат не было.', cashSpent: '{period}: расходы {som} ({list}).', cashSpentNone: '{period}: расходов нет.', cashOn: '{period}, {what}: {som} ({list}).', cashOnly: '{period}, {what}: {som}.', cashOnNone: '{period}, {what}: расходов нет.', cashOld: '{period}: по статьям так далеко не вижу, итог — в «Отчётах».',
    here: 'Сейчас на работе: {list}.', hereNone: 'Сейчас на работе никто не отмечен. Отмечаются сами — кнопкой «Я на работе».', since: '{who} (с {t})', oneHere: '{who} на работе с {t}.', oneAway: '{who} сейчас не на работе. По дням — в карточке.',
  },
  ky: {
    all: 'Алынды {got}, техниктерге {techs}, чыгым {spent}. Калды {left}.', noDays: 'Тапшырылганды күн-күнү менен эсептебейм.', average: '{period}: бир заказ орточо {som}. Тапшырылган жумуш — {n}.', compareSpent: '{period}: чыгым {som}, мурун {before} болчу.', compareLeft: '{period}: калды {som}, мурун {before} болчу. Алынды {got}, техниктерге {techs}, чыгым {spent}.', dueNow: 'Азыр төлөнө турганы — {som}.', paidInCard: 'Канча берилгени — карточкасында, «Төлөмдөрдө».',
    profit: '{period}: алынды {got}, техниктерге {techs}, чыгым {spent}. Калды {left}.', got: '{period}: алынды {som}{was}.', spent: '{period}: чыгым {som}.', wages: '{period}: техниктерге эсептелди {som}. Канча төлөнө элек экенин «Техниктерге канча карызбыз» деп сураңыз.', done: '{period}: тапшырылган жумуш — {n}, {som}.',
    techs: '{period}: {list}.', tech: '{who}, {period}: тапшырганы — {units}, эсептелди {som}, мөөнөтүндө — {all} ичинен {on}.', techRow: '{who} — {units}, {som}', techNone: '{who}, {period}: тапшырылган жумуш жок.',
    works: '{period}, эң көп жасалганы: {list}.', kindNone: '{period}: {name} — мындай жумуш тапшырылган жок.', workRow: '{name} — {n}', kind: '{period}: {name} — {n}, {som}.', clinics: '{period}, жумуштардын суммасы боюнча: {list}.', clinicRow: '{name} — {som}',
    clinic: '{name}, {period}: жумуш — {n}, {som}, алынды {got}.', clinicTish: '{name}, {period}: жумуш — {n}, {som}.', none: '{period}: тапшырылган жумуш жок.',
    rework: '{period}: кайра жасалганы — {n}{lab}.{why}{cost}', reworkNone: '{period}: кайра жасалган жумуш жок.', byLab: ', биздин ката — {n}', why: ' Себептери: {list}.', cost: ' Канчага турду: {som}.',
    compare: '{period}: алынды {som}{pct}. Тапшырылган жумуш — {n}, мурун {before} болчу.', was: ', мурун {som} болчу', up: ' (мурункудан {n}% көп)', down: ' (мурункудан {n}% аз)', noReason: 'себеби жазылган эмес',
    today: 'Бүгүн', yesterday: 'Кечээ', week: 'Акыркы 7 күндө', weekNow: 'Бул жумада', weekPrev: 'Өткөн жумада',
    cashGot: '{period}: алынды {som} ({list}).', cashGotNone: '{period}: төлөм болгон жок.', cashSpent: '{period}: чыгым {som} ({list}).', cashSpentNone: '{period}: чыгым жок.', cashOn: '{period}, {what}: {som} ({list}).', cashOnly: '{period}, {what}: {som}.', cashOnNone: '{period}, {what}: чыгым жок.', cashOld: '{period}: мынчалык алыскы чыгымдын эмнеге кеткенин көрбөйм, жыйынтыгы — «Отчёттордо».',
    here: 'Азыр жумушта: {list}.', hereNone: 'Азыр жумушта эч ким белгиленген жок. Өздөрү белгилешет — «Мен жумуштамын» баскычы менен.', since: '{who} ({t} тартып)', oneHere: '{who} {t} тартып жумушта.', oneAway: '{who} азыр жумушта эмес. Күндөр боюнча — карточкасында.',
  },
} satisfies Record<LinkLang, Record<string, string>>
const say = (lang: LinkLang) => translator<keyof typeof TEXTS.ru>(TEXTS, lang)

/** Начала месяцев; «ма» — только «май, мая, мае»: «Майрам» — имя. */
const MONTHS = ['январ', 'феврал', 'март', 'апрел', 'ма', 'июн', 'июл', 'август', 'сентябр', 'октябр', 'ноябр', 'декабр']
const MONTH = `(${MONTHS.map((m) => m === 'ма' ? 'ма(?=[йяюе])' : m).join('|')})(?:ь|й|я|е|ю|ем|а|у|ом|и|ей|й?[дт]а|й?[дт]агы|й?[дт]ын|ды|га|ка|ская|ский|ские|скую)?(?= )`
/** «За октябрь», «в прошлом месяце», «за 3 месяца», «с начала года» — месяцы отчёта (не больше года) и фраза без них. */
export function periodIn(text: string, today: string): { period?: Period; rest: string } {
  const now = today.slice(0, 7)
  const year = Number(now.slice(0, 4))
  const cut = (m: RegExpExecArray) => ` ${text.replace(m[0], ' ').trim()} `.replace(/ {2,}/g, ' ')
  // Названный месяц — последний, что уже был: «за декабрь» в ноябре — прошлогодний
  const named = [...text.matchAll(new RegExp(` (?:за |в |во |с |по |и |до )?${MONTH}(?: (20\\d\\d)(?: год[а-я]*| г)?(?= ))?`, 'g'))]
  if (named.length && !new RegExp(` \\d{1,2}(?:-го|го)? ${MONTH}`).test(text)) {
    const month = (m: RegExpExecArray) => {
      const at = `${m[2] ?? year}-${String(MONTHS.indexOf(m[1]!) + 1).padStart(2, '0')}`
      return at > now ? `${year - 1}${at.slice(4)}` : at
    }
    // «С сентября» — по сегодня; «с сентября по октябрь» — оба названы
    const all = [...named.map(month), ...(named.length === 1 && named[0]![0].startsWith(' с ') ? [now] : [])].sort()
    const from = all[0]! < monthBefore(all.at(-1)!, 11) ? monthBefore(all.at(-1)!, 11) : all[0]!
    return { period: { from, to: all.at(-1)! }, rest: ` ${named.reduce((left, m) => left.replace(m[0], ' '), text).trim()} `.replace(/ {2,}/g, ' ') }
  }
  const last = (n: number): Period => ({ from: monthBefore(now, n - 1), to: now })
  /** Три месяца сезона: прошедшая или идущая зима, весна…; ещё не наступил — прошлогодний. */
  const season = (first: number): Period => {
    const start = `${year}-${String(first).padStart(2, '0')}`
    const from = start > now ? `${year - 1}${start.slice(4)}` : start
    const to = monthBefore(from, -2)
    return { from, to: to > now ? now : to }
  }
  const rules: [RegExp, (m: RegExpExecArray) => Period][] = [
    [/ (?:за |в )?позапрошл[а-я]* месяц[а-я]* | мурунку айдын алдындагы ай(?:да|дагы)? /, () => ({ from: monthBefore(now, 2), to: monthBefore(now, 2) })],
    [/ (?:за |в )?(20\d\d)(?: год[а-я]*| г|-?жыл[а-я]*| жыл[а-я]*) /, (m) => ({ from: `${m[1]}-01`, to: `${m[1]}-12` > now ? now : `${m[1]}-12` })],
    [/ (?:за |в )?(?:эту |эта |прошл[а-я]* )?(?:лет(?:о|ом)|жай(?:да|ында|кысын)?) /, () => season(6)], [/ (?:за |в )?(?:эту |прошл[а-я]* )?(?:осень|осенью|күз(?:дө|үндө)?) /, () => season(9)],
    [/ (?:за |в )?(?:эту |прошл[а-я]* )?(?:зим(?:а|у|ой)|кыш(?:та|ында|кысын)?) /, () => season(12)], [/ (?:за |в )?(?:эту |прошл[а-я]* )?(?:весн(?:а|у|ой)|жаз(?:да|ында)) /, () => season(3)],
    [/ (?:за |в )?(?:прошл[а-я]*|предыдущ[а-я]*) месяц[а-я]* | өткөн ай(?:да|дагы|дын|ы)? /, () => ({ from: monthBefore(now, 1), to: monthBefore(now, 1) })],
    [/ (?:за )?(?:последн[а-я]* )?(\d{1,2}) (?:месяц[а-я]*|ай(?:да|дагы|дын|га|ы|лык)?) /, (m) => last(Math.min(12, Math.max(1, Number(m[1]))))],
    [/ (?:за )?(?:последн[а-я]* )?(?:пол ?года|полугоди[а-я]*|жарым жыл[а-я]*) /, () => last(6)],
    [/ (?:за |в )?(?:этот |этом |последн[а-я]* )?квартал[а-я]* /, () => last(3)],
    [/ (?:за |в )?прошл[а-я]* год(?:а|у|ом)? | былтыр[а-я]* | өткөн жыл(?:да|дагы|ы)? /, () => ({ from: `${year - 1}-01`, to: `${year - 1}-12` })],
    [/ (?:в )?(?:этом|этот|текущ[а-я]*) год(?:у|а)? | с начала года | быйыл[а-я]* | бул жыл(?:да|дагы|ы)? /, () => ({ from: `${year}-01`, to: now })],
    [/ (?:за )?(?:весь |целый |последн[а-я]* )?год(?:а|у|овой|овая|овую)? | за все время | (?:бир )?жыл(?:да|дык| ичинде)? /, () => last(12)],
    [/ (?:за |в )?(?:этот |этом |текущ[а-я]* |последн[а-я]* |весь )?месяц[а-я]* | (?:бул )?ай(?:да|ы| ичинде)? /, () => last(1)],
  ]
  for (const [re, period] of rules) {
    const m = re.exec(text)
    if (m) return { period: period(m), rest: cut(m) }
  }
  return { rest: text }
}

type Days = { from: string; to: string; name: 'today' | 'yesterday' | 'week' | 'weekNow' | 'weekPrev' }
/** «Сегодня», «вчера», «за неделю» — таких отчётов нет: считаем по списку оплат и расходов кассы. */
function daysIn(text: string, today: string): Days | undefined {
  const monday = addDays(today, -((new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7))
  if (/ (?:сегодня|за сегодня|за день|бүгүн) /.test(text)) return { from: today, to: today, name: 'today' }
  if (/ (?:вчера|кечээ) /.test(text)) return { from: addDays(today, -1), to: addDays(today, -1), name: 'yesterday' }
  if (/ (?:прошл[а-я]*|предыдущ[а-я]*) недел[а-я]* | өткөн жума/.test(text)) return { from: addDays(monday, -7), to: addDays(monday, -1), name: 'weekPrev' }
  if (/ (?:этой|эту|текущ[а-я]*) недел[а-я]* | бул жума/.test(text)) return { from: monday, to: today, name: 'weekNow' }
  return / недел[а-я]* | жумада | бир жума/.test(text) ? { from: addDays(today, -6), to: today, name: 'week' } : undefined
}

/** Дни, о которых спросили, и как их назвать: «вчера», «за 7 дней», «октябрь». */
export function spanIn(text: string, lang: LinkLang, today: string): { from: string; to: string; name: string } | undefined {
  const { period } = periodIn(text, today)
  if (period) return { from: `${period.from}-01`, to: `${period.to}-31`, name: periodName(period, lang, today) }
  const days = daysIn(text, today)
  return days && { from: days.from, to: days.to, name: say(lang)(days.name) }
}

/** «А за октябрь?», «на 200 г», «а в прошлом году» — только период или граммы, больше ничего: тот же вопрос с другой цифрой. */
export function refined(text: string, today: string): string | undefined {
  // «А за прошлый?» — месяц: о нём и говорили
  const said = text.replace(/^ (?:(?:а|и|ну|ал эми) )*/, ' ').replace(/^ (?:за |в )?(позапрошл|прошл|предыдущ)(?:ый|ом|ий|ем) $/, ' за $1ый месяц ').replace('предыдущый', 'прошлый')
  const { period, rest } = periodIn(said, today)
  return period && !rest.trim() || gramsIn(said) && said.trim().split(' ').length <= 3 ? said.trim() : undefined
}

/** «Октябрь», «Сентябрь — ноябрь», «Декабрь 2025 — ноябрь 2026»; год — только если он не этот. */
export function periodName({ from, to }: Period, lang: LinkLang, today: string): string {
  const [first, last, now] = [from, to, today].map((x) => x.slice(0, 4))
  const end = `${monthText(lang, to)}${last === now && first === last ? '' : ` ${last}`}`
  return from === to ? end : `${monthText(lang, from)}${first === last ? '' : ` ${first}`} — ${end.toLowerCase()}`
}

const REWORK = / (?:передел[а-я]*|возврат[а-я]*|возвраща[а-я]*|брак[а-я]*|кайра жас[а-яөүң]*) /
const PROFIT = / (?:прибыл[а-я]*|(?:в|по) кассе|наличн[а-я]*|остаток (?:в |по )?касс[а-я]*|кассада|накталай|чистыми|чистая|пайда[а-я]*|в плюсе|в минусе|осталось денег|таза киреше) /
const COMPARE = / (?:сравни[а-я]*|по сравнению|чем раньше|выросл[аи]?|упал[аи]?|рост|динамик[а-я]*|салыштыр[а-я]*) | (?:лучше|хуже|больше|меньше) (?:чем )?(?:в )?прошл/
const BEST = / (?:лучш[а-я]*|больше вс[а-я]*|быстрее вс[а-я]*|самый|самая|кто сколько|рейтинг[а-я]*|эң (?:көп|жакшы)) | көп (?:иш |жумуш )?(?:жаса|иште|тапшыр|тап|акча|алып)/
const DONE = / (?:сдали|сдано|сделали|сделано|выполнили|выполнено|отработали|тапшырдык|тапшырылды|жасадык|жасалды) /
const GOT = / (?:заработали|заработал[аи]?|получили|получено|выручк[а-я]*|доход[а-я]*|оборот[а-я]*|поступил[аои]*|пришло|таптык|алдык|алынды|түштү|түшкөн|киреше[а-я]*) /
const SPENT = / (?:потратил[аи]?|потрачено|расход[а-я]*|ушло|тратим|чыгым[а-яөүң]*|кетти|короттук) /
/** Без периода — только прямо о расходах: «сколько ушло циркония» спрашивают склад. */
/** «Сколько потратили» — и ничего больше: значит, о деньгах. */
const JUST_SPENT = /^ (?:а |и |ну )?(?:сколько|канча) (?:мы |всего |денег |акча )*(?:потратили|потрачено|ушло|тратим|короттук|кетти) (?:денег |всего )?$/
const EXPENSES = / (?:расход(?:ы|ов|а)?|чыгым[а-яөүң]*) /
/** «Отчёт за октябрь», «итоги месяца»; скачать — это уже кнопка в самих «Отчётах». */
const ALL = / (?:отч[её]т[а-я]*|итог[а-я]*|сводк[а-я]*|отработали|жыйынтык[а-яөүң]*) /
const MANY = / (?:сколько|какая|какой|какие|какую|канча|канчага|покажи|скажи) /

const PAST = / (?:сделал[аи]?|сдал[аи]?|жасады|жасадык|тапшырдык|тапшырды) /
type Topic = 'average' | 'wages' | 'all' | 'rework' | 'compare' | 'profit' | 'tech' | 'clinic' | 'works' | 'kind' | 'done' | 'got' | 'spent'
/** О чём отчёт. Без периода спрашивают и о том, что видно сразу («есть переделки?», «сколько заработал Азамат») — это не сюда. */
function topicOf(text: string, dated: boolean, daily: boolean, { tech, client }: { tech?: unknown; client?: unknown }): Topic | undefined {
  if (REWORK.test(text)) return (dated || / (?:сколько|канча) /.test(text)) && !/ (?:в работе|сейчас|азыр) /.test(text) || / (?:почему|причин[а-я]*|из-за|чья|кто винов[а-я]*|обошл[а-я]*|стоил[аи]|статистик[а-я]*|эмнеге|себеп[а-я]*|кимдин) /.test(text) ? 'rework' : undefined
  if (COMPARE.test(text)) return 'compare'
  if (/ средн[а-я]* (?:\S+ )?(?:чек|цен|стоимост|заказ|сумм|наряд)| орточо/.test(text)) return 'average'
  if (!tech && !/ не /.test(text) && / (?:техникам|сотрудникам|на зарплат[а-я]*|техниктерге|айлыкка) /.test(text) && / (?:выплатил[аи]?|выплачено|заплатил[аи]?|отдал[аи]?|ушло|потратил[аи]?|начислил[аи]?|начислено|төлөдүк|бердик|эсептелди) /.test(text)) return 'wages'
  if (dated && ALL.test(text) && !tech && !client && !/ (?:excel|эксел|скача|выгруз)/.test(text)) return 'all'
  if (PROFIT.test(text) && !client || / (?:что|как|как дела|эмне) (?:у нас )?с деньгами | акча (?:жагы )?кандай /.test(text)) return 'profit'
  if (tech && dated && / (?:выплатил[аи]?|заплатил[аи]?|дали|төлөдүк|төлөдү) /.test(text)) return 'tech'
  if (tech) return / (?:сделал[аи]?|сдал[аи]?|успевает|выполнил[аи]?|жасады|тапшырды) /.test(text) && MANY.test(text) || (dated || / (?:сколько|канча) .*(?:заработал|тапты)/.test(text)) && / (?:заработал[аи]?|получил[аи]?|начисл[а-я]*|работал[аи]?|тапты|алды) /.test(text) ? 'tech' : undefined
  if (client) return (dated || / (?:сколько|канча) .*(?:(?:за|о)платил|перевел|принес|төлөдү|берди)/.test(text)) && / (?:принес[а-я]*|сделали|сдали|работ[а-я]*|заказ[а-я]*|заработали|получили|оборот|заплатил[аи]?|берди|алдык) /.test(text) && MANY.test(text) ? 'clinic' : undefined
  // «Кто принёс больше всего» — о клиниках: техники делают, а деньги приносят они
  if (!/ техник| сотрудник/.test(text) && / кто .*принес| принес[а-я]* больше вс/.test(text)) return 'clinic'
  if (/ (?:техник[а-я]*|сотрудник[а-я]*|кто|ким) /.test(text) && !/ (?:должен|должна|должны|платит|клиник[а-я]*|клиент[а-я]*|заказыва[а-я]*|свобод[а-я]*|загружен[а-я]*|сегодня|завтра|сейчас) /.test(text) && (BEST.test(text) || dated && (DONE.test(text) || PAST.test(text) || / (?:заработал|тапты) /.test(text)))) return 'tech'
  if (/ (?:клиник[а-я]*|клиент[а-я]*|врач[а-я]*) /.test(text) && (dated && (BEST.test(text) || GOT.test(text) || / принес/.test(text)) || / көп (?:акча|пайда|киреше)/.test(text) || / (?:выгодн[а-я]*|прибыльн[а-я]*|больше вс[а-я]* (?:денег|принес[а-я]*|плат[а-я]*)) /.test(text))) return 'clinic'
  if (/ (?:чаще всего|сам(?:ая|ые|ую) част(?:ая|ые|ую)|популярн[а-я]*|что больше всего|какие работы (?:больше|чаще)|эң көп жасал[а-я]*) /.test(text) && !/ клиник| клиент/.test(text)) return 'works'
  if ((dated || DONE.test(text)) && kindIn(text) && MANY.test(text)) return 'kind'
  // «Что отдали вчера» — по дням не считаем, скажем об этом и назовём месяц
  if (daily && / (?:что|эмне) /.test(text) && / (?:сдали|отдали|сделали|закончили|отвезли|отправили|тапшырдык|бердик|жасадык) /.test(text)) return 'done'
  if (DONE.test(text) && MANY.test(text) && (dated || daily || / работ| заказ| жумуш/.test(text))) return 'done'
  if (dated && GOT.test(text) || / (?:оборот[а-я]*|выручк[а-я]*|доход[а-я]*|киреше[а-я]*) /.test(text)) return 'got'
  return (dated ? SPENT.test(text) : EXPENSES.test(text) || JUST_SPENT.test(text)) && MANY.test(text) ? 'spent' : undefined
}

const left = (t: Report['total']) => t.gotSom - t.techsSom - t.spentSom
const top = <X>(rows: readonly X[], by: (x: X) => number, n = 3) => [...rows].filter((x) => by(x) > 0).sort((a, b) => by(b) - by(a)).slice(0, n)

type Cash = Schemas['LabClientViewsMoneyPage']
const CASH = '/web/l/money'
/** «Сколько получили сегодня», «сколько потратили за неделю», «на что ушли деньги в этом месяце»: по оплатам и расходам кассы. */
function cash(text: string, world: AskWorld, said: Period | undefined): AskAnswer | undefined {
  const { lang, today, money } = world
  const days = said ? undefined : daysIn(text, today)
  const got = GOT.test(text) && !/ что (?:к нам |нам |у нас |нового |сегодня )*(?:пришло|поступило) /.test(text) || / (?:заплатил[аи]?|оплатил[аи]?|оплат[а-я]*|платеж[а-я]*|касс[а-я]*|төлөдү|төлөштү|төлөм[а-яөүң]*) /.test(text) && MANY.test(text)
  const what = / (?:на что|куда|эмнеге|кайда) /.test(text) && / (?:потрат[а-я]*|уш(?:ли|ло)|тратим|деньги|расход[а-я]*|кетти|кет(?:ип|үүдө)|короттук) /.test(text) || / (?:больш|крупн|основн|главн)[а-я]* (?:расход|трат)| расход[а-я]* (?:сам[а-я]* )?(?:больш|крупн)| больше всего (?:тратим|уходит|потратили)| эң көп (?:эмнеге )?(?:чыгым|кет)| чыгым[а-яөү]* эмнеге| эмнеге (?:көп|кетет) /.test(text)
  const spent = SPENT.test(text) || what || / (?:платим|заплатили|платили|төлөйбүз|төлөдүк) (?:за|на)? ?/.test(text)
  const category = spent ? CATEGORIES.find((c) => CATEGORY_SAID[c]?.test(text)) : undefined
  if (!(days && (got || spent)) && !what && !(category && (said || MANY.test(text)))) return undefined
  if (/ (?:склад[а-я]*|техник[а-я]*|сделали|сдали) /.test(text)) return undefined
  const t = say(lang)
  if (!money) return { say: askText(lang)('noMoney') }
  const link = { href: '#/money', label: askText(lang)('toMoney') }
  const base = { link, need: [CASH] }
  const data = world.extra?.[CASH] as Cash | null | undefined
  if (!data) return { ...base, say: doText(lang)('looking') }
  const at = days ?? (said ? { from: `${said.from}-01`, to: `${said.to}-31` } : { from: `${today.slice(0, 7)}-01`, to: `${today.slice(0, 7)}-31` })
  const period = days ? t(days.name) : periodName(said ?? { from: today.slice(0, 7), to: today.slice(0, 7) }, lang, today)
  const inside = (day: string) => day >= at.from && day <= at.to
  const total = (list: readonly { som: number }[]) => list.reduce((n, x) => n + x.som, 0)
  if (!spent) {
    const list = data.receipts.filter((r) => inside(dateOf(r.paidAt)))
    return { ...base, say: list.length ? t('cashGot', { period, som: somText(total(list)), list: rows(list.map((r) => [r.clientName, r.som])) }) : t('cashGotNone', { period }) }
  }
  // Касса отдаёт последние сто расходов: период старше — итог только в отчётах
  if (data.expenses.length >= 100 && data.expenses.at(-1)!.spentOn > at.from) return { ...base, say: t('cashOld', { period }), link: { href: '#/reports', label: reportText(lang)('title') } }
  const list = data.expenses.filter((x) => inside(x.spentOn) && (!category || x.category === category))
  const name = moneyText(lang)
  if (category) {
    const on = { period, what: name(category).toLowerCase(), som: somText(total(list)) }
    // Подписей нет — повторять в скобках «Аренда» незачем
    return { ...base, say: !list.length ? t('cashOnNone', on) : list.some((x) => x.note) ? t('cashOn', { ...on, list: rows(list.map((x) => [x.note ?? name(x.category), x.som])) }) : t('cashOnly', on) }
  }
  return { ...base, say: list.length ? t('cashSpent', { period, som: somText(total(list)), list: rows(list.map((x) => [name(x.category), x.som])) }) : t('cashSpentNone', { period }) }
}
const CATEGORIES = ['MATERIALS', 'RENT', 'EQUIPMENT', 'DELIVERY', 'TAX'] as const
const CATEGORY_SAID: Partial<Record<string, RegExp>> = { MATERIALS: / материал/, RENT: / (?:аренд|ижара)/, EQUIPMENT: / (?:оборудован|жабдуу)/, DELIVERY: / (?:доставк|такси|жеткир)/, TAX: / (?:налог|салык)/ }
/** «Улыбка — 3 000 сом, Арча — 2 000 сом»: одинаковые складываем, крупные — первыми. */
function rows(list: readonly (readonly [string, number])[]): string {
  const sums = new Map<string, number>()
  for (const [name, som] of list) sums.set(name, (sums.get(name) ?? 0) + som)
  return [...sums].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([name, som]) => `${name} — ${somText(som)}`).join(', ')
}

/** Ответ по отчёту; отчёта ещё нет — просит окно загрузить (need). Период не назвали — этот месяц. */
export function report(text: string, world: AskWorld): AskAnswer | undefined {
  const { lang, today, money, techs, own, works } = world
  const { period: said, rest } = periodIn(text, today)
  const tech = closest(rest, techs, (x) => x.name)[0]
  const clinics = [...new Map([...own.clients.map((c) => [`own-${c.id}`, c.name] as const), ...works.filter((w) => w.labId != null).map((w) => [w.clinicKey, w.clinic] as const)]).values()]
  const clinic = tech ? undefined : closest(rest, clinics, (c) => c)[0]
  const paid = tech || clinic || PROFIT.test(text) ? undefined : cash(text, world, said)
  if (paid) return paid
  const topic = topicOf(text, said != null, daysIn(text, today) != null, { tech, client: clinic })
  if (!topic) return undefined
  if (!money) return topic === 'rework' ? undefined : { say: askText(lang)('noMoney') }
  const now = today.slice(0, 7)
  // «Сравни с прошлым месяцем» — этот месяц против прошлого; «сравни октябрь с сентябрём» — последний из них
  const period = topic === 'compare' && said ? / прошл| өткөн/.test(text) && said.from === said.to ? { from: now, to: now } : / с /.test(text) && said.from !== said.to ? { from: said.to, to: said.to } : said : said ?? { from: now, to: now }
  const path = `/web/l/report?from=${period.from}&to=${period.to}`
  const data = world.extra?.[path] as Report | null | undefined
  const link = { href: '#/reports', label: reportText(lang)('title') }
  const base = { link, need: [path], report: rest.trim() }
  if (!data) return { ...base, say: doText(lang)('looking') }
  // «Сколько сдали сегодня»: по дням сданное не считаем — говорим за месяц
  const daily = topic === 'done' && !said && daysIn(text, today) ? `${say(lang)('noDays')} ` : ''
  return { ...base, say: daily + told(topic, data, periodName(period, lang, today), rest, { lang, tech: tech?.name, techId: tech?.id, clinic, due: tech?.dueSom }) }
}

function told(topic: Topic, { total, before, techs, clinics, works, reworks }: Report, period: string, text: string, { lang, tech, techId, clinic, due }: { lang: LinkLang; tech?: string; techId?: number; clinic?: string; due?: number }): string {
  const t = say(lang)
  const none = t('none', { period })
  switch (topic) {
    case 'all': return `${total.works ? t('done', { period, n: total.works, som: somText(total.doneSom) }) : none} ${t('all', { got: somText(total.gotSom), techs: somText(total.techsSom), spent: somText(total.spentSom), left: somText(left(total)) })}`
    case 'profit': return t('profit', { period, got: somText(total.gotSom), techs: somText(total.techsSom), spent: somText(total.spentSom), left: somText(left(total)) })
    case 'got': return t('got', { period, som: somText(total.gotSom), was: before.gotSom ? t('was', { som: somText(before.gotSom) }) : '' })
    case 'wages': return t('wages', { period, som: somText(total.techsSom) })
    case 'spent': return t('spent', { period, som: somText(total.spentSom) })
    case 'average': return total.works ? t('average', { period, som: somText(Math.round(total.doneSom / total.works)), n: total.works }) : none
    case 'done': return total.works ? t('done', { period, n: total.works, som: somText(total.doneSom) }) : none
    case 'compare': {
      if (/ (?:расход|чыгым)/.test(text)) return t('compareSpent', { period, som: somText(total.spentSom), before: somText(before.spentSom) })
      if (PROFIT.test(text)) return t('compareLeft', { period, som: somText(left(total)), before: somText(left(before)), got: somText(total.gotSom), techs: somText(total.techsSom), spent: somText(total.spentSom) })
      const pct = change(total.gotSom, before.gotSom)
      return t('compare', { period, som: somText(total.gotSom), pct: typeof pct === 'number' ? t(pct > 0 ? 'up' : 'down', { n: Math.abs(pct) }) : '', n: total.works, before: before.works })
    }
    case 'tech': {
      if (tech) {
        const x = techs.find((r) => r.id === techId)
        return (x ? t('tech', { who: tech, period: period.toLowerCase(), units: x.units, som: somText(x.som), on: x.inTime, all: x.tasks }) : t('techNone', { who: tech, period: period.toLowerCase() })) + (/ (?:выплатил|заплатил|дали|төлөд)/.test(text) ? ` ${t('paidInCard')}` : due != null && / (?:заработ|получ|начисл|тап|алды)/.test(text) ? ` ${t('dueNow', { som: somText(due) })}` : '')
      }
      const rows = top(techs, (x) => x.units, 5)
      return rows.length ? t('techs', { period, list: rows.map((x) => t('techRow', { who: x.name, units: x.units, som: somText(x.som) })).join('; ') }) : none
    }
    case 'clinic': {
      const row = clinic && clinics.find((c) => c.name === clinic)
      if (clinic) return row ? t(row.tish ? 'clinicTish' : 'clinic', { name: row.name, period: period.toLowerCase(), n: row.works, som: somText(row.doneSom), got: somText(row.gotSom) }) : none
      const rows = top(clinics, (c) => c.doneSom)
      return rows.length ? t('clinics', { period, list: rows.map((c) => t('clinicRow', { name: c.name, som: somText(c.doneSom) })).join('; ') }) : none
    }
    case 'works': {
      const rows = top(works.filter((w) => !w.sale), (w) => w.units, 5)
      return rows.length ? t('works', { period, list: rows.map((w) => t('workRow', { name: w.name, n: w.units })).join(', ') }) : none
    }
    case 'kind': {
      const kind = kindIn(text)!
      const near = closest(text, works, (w) => w.name).filter((w) => kind[0].test(plain(w.name)))
      const rows = near.length ? near : works.filter((w) => kind[0].test(plain(w.name)))
      if (!rows.length) return t('kindNone', { period, name: kind[1] })
      return t('kind', { period, name: rows.length === 1 ? rows[0]!.name : kind[1], n: rows.reduce((n, w) => n + w.units, 0), som: somText(rows.reduce((n, w) => n + w.som, 0)) })
    }
    case 'rework': {
      if (!reworks.count) return t('reworkNone', { period })
      const why = [...reworks.reasons].sort((a, b) => b.orders.length - a.orders.length).slice(0, 4).map((r) => `${r.reason ? reworkText(lang)(r.reason).toLowerCase() : t('noReason')} — ${r.orders.length}`)
      return t('rework', { period, n: reworks.count, lab: reworks.lab ? t('byLab', { n: reworks.lab }) : '', why: why.length ? t('why', { list: why.join(', ') }) : '', cost: reworks.costSom ? t('cost', { som: somText(reworks.costSom) }) : '' })
    }
  }
}

/** «Кто сейчас на работе», «во сколько пришёл Азамат»: отмечаются сами, кнопкой «Я на работе». */
export function atWork(text: string, { lang, techs }: AskWorld): AskAnswer | undefined {
  const t = say(lang)
  const tech = closest(text, techs, (x) => x.name)[0]
  if (tech) {
    if (!/ (?:пришел|пришла|ушел|ушла|на работе|на месте|на смене|во сколько|(?:келди|кетти|жумушта)(?:би|бы)?) /.test(text)) return undefined
    return { say: tech.hereSince ? t('oneHere', { who: tech.name, t: clock(tech.hereSince) }) : t('oneAway', { who: tech.name }), link: { href: techHref(tech.id), label: tech.name } }
  }
  if (!/ кто онлайн | (?:кто|кого|ким) (?:сейчас |сегодня |уже |у нас |еще |азыр |бүгүн )*(?:на работе|на месте|на смене|в лаборатории|пришел|пришли|вышел|работает|не пришел|жумушта|келди) | жумушта (?:азыр )?(?:ким|кимдер) /.test(text)) return undefined
  const here = techs.filter((x) => x.hereSince)
  return { say: here.length ? t('here', { list: here.map((x) => t('since', { who: x.name, t: clock(x.hereSince!) })).join(', ') }) : t('hereNone'), link: { href: '#/team', label: askText(lang)('toTeam') } }
}
