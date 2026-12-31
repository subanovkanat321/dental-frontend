import { addDays, somText } from '../../lib/time'
import { whatsappUrl } from '../../lib/texts'
import { linkDayText } from '../linkPage'
import type { AskAnswer, AskWorld } from './labAsk'
import { answerOf, asks, byKeys, capital, dayIn, dayName, orders, shiftIn, target, worksIn, type AskedWork, type Deal, type DealOf, type Doing, type Found } from './labAskDeal'
import { doText } from './labAskDoTexts'
import { askText } from './labAskTexts'
import { closest, kindIn, KINDS, nextDate, plain, words } from './labAskWords'
import { making, orderPath, type Tech, type Work } from './labData'
import { doctorsOf } from './labDoctors'
import { counted, emptyLine, totalOf, type Line } from './labLines'
import { missing } from './labMissing'
import { ownText, type OwnStatus } from './labOwnTexts'
import type { Schemas } from '../../api/client'
import { reworkText, type ReworkFault, type ReworkReason } from './labReworkTexts'
import { askedTeeth, wholeJaws } from './labTeethCodes'
import { workGroups } from './labWorkGroups'

/** Дела Альтрона про заказы: срок, техник, состояние нескольких, переделка, новый заказ, сообщение клинике. */
export type OrderTasks = Schemas['LabTeamViewsOrderTasks']

const FAR = 365
const open = (w: Work) => w.stage !== 'SHIPPED'

/** «Заказ № 5, Улыбка»; несколько — номерами. */
export function headOf(works: readonly Work[], { lang }: Pick<AskWorld, 'lang'>): string {
  const t = doText(lang)
  return works.length === 1 ? t('head', { n: works[0]!.number, clinic: works[0]!.clinic }) : t('many', { list: works.map((w) => w.number).join(', ') })
}

type Aimed = DealOf<'due' | 'task' | 'rework' | 'message'>
/** Заказы дела — или вопрос «Какой заказ?» с кнопками: из подошедших, а не назвали ничего — из тех, что сдавать раньше. */
function aim(deal: Aimed, world: AskWorld, which: (w: Work) => boolean): Work[] | AskAnswer {
  const works = byKeys(deal.keys, world)
  if (works.length) return works
  const t = doText(world.lang)
  const from = (deal.from ? byKeys(deal.from, world) : world.works.filter(which)).slice(0, 6)
  if (!from.length) return { say: t('stageNone') }
  const one = from.every((w) => w.clinicKey === from[0]!.clinicKey)
  return { deal, say: t('which'), choices: from.map((w) => ({ label: `№ ${w.number} · ${one ? w.brief : w.clinic}`, deal: { ...deal, keys: [w.key], from: undefined } as Deal })) }
}

/** Заказ не назвали — значит, тот, о котором только что говорили: «перенеси на пятницу». */
const aimed = (found: Found, world: AskWorld) => found.works.length ? target(found) : { keys: world.about ? [world.about] : [] }

/** Ответ на «Какой заказ?»: номер, клиника, работа — или «второй» по списку. */
function reaim(text: string, deal: Aimed, world: AskWorld, which: (w: Work) => boolean): { keys: string[]; from?: string[] } | undefined {
  if (deal.keys.length && !/ (?:заказ|наряд|№)/.test(text)) return undefined
  const from = deal.from ? byKeys(deal.from, world) : undefined
  const found = worksIn(text, from ? { ...world, works: from } : world, which)
  if (found.works.length) return target(found)
  const n = from && Number(/^ (\d{1,2}) $/.exec(text)?.[1])
  return n && from[n - 1] ? { keys: [from[n - 1]!.key] } : undefined
}

/** Дни кнопками: завтра, через 3 дня, через неделю. */
const days = <D extends Deal>(deal: D, { lang, today }: AskWorld) => {
  const t = doText(lang)
  return ([['tomorrow', 1], ['in3', 3], ['in7', 7]] as const).map(([key, n]) => ({ label: capital(t(key)), deal: { ...deal, day: addDays(today, n), shift: undefined } as Deal }))
}
/** Срок: прошедший день и дальше года сервер не примет — переспрашиваем. */
function wrongDay(day: string, deal: Deal, world: AskWorld): AskAnswer | undefined {
  const t = doText(world.lang)
  if (day < world.today) return { deal: { ...deal, day: undefined, shift: undefined } as Deal, say: t('duePast', { day: linkDayText(world.lang, day) }), choices: days(deal, world) }
  return day > addDays(world.today, FAR) ? { deal: { ...deal, day: undefined, shift: undefined } as Deal, say: t('dueFar'), choices: days(deal, world) } : undefined
}
const dayOf = (text: string, today: string) => dayIn(text, today, (n) => nextDate(n, today))

const MOVE = / (?:перенес[а-я]*|перенос[а-я]*|сдвин[а-я]*|отлож[а-я]*|продли[а-я]*|жылдыр[а-яөүң]*) /
const TERM = / (?:срок[а-я]*|дат[ау]|мөөнөт[а-яөүң]*) /

export const due: Doing<'due'> = {
  hear(said, world) {
    const moves = MOVE.test(said.text)
    if (asks(said) || (!moves && !TERM.test(said.text))) return undefined
    const { shift, rest } = shiftIn(said.text)
    const { day, rest: left } = shift ? { day: undefined, rest } : dayOf(rest, world.today)
    const found = worksIn(left, world, making)
    if (found.lost != null) return { say: doText(world.lang)('orderNone', { n: found.lost }) }
    // «Срок заказа 5 — пятница»: без «перенеси» нужны и заказ, и день
    if (!moves && !((day || shift) && found.works.length) && !(orders(said.text) && found.works.length)) return undefined
    return { kind: 'due', ...aimed(found, world), day, shift }
  },
  more(deal, { text }, world) {
    const said = answerOf(text)
    const { shift, rest } = shiftIn(said)
    const { day, rest: left } = shift ? { day: undefined, rest } : dayOf(rest, world.today)
    const to = reaim(left, deal, world, making)
    if (!day && !shift && !to) return undefined
    return { ...deal, ...to, day: day ?? (shift ? undefined : deal.day), shift: shift ?? (day ? undefined : deal.shift) }
  },
  show(deal, world) {
    const works = aim(deal, world, making)
    if (!Array.isArray(works)) return works
    const { lang, today } = world
    const t = doText(lang)
    const live = works.filter(making)
    if (!live.length) return { say: t('dueClosed', { head: headOf(works, world) }) }
    const head = headOf(live, world)
    const one = live.length === 1 ? live[0]! : undefined
    const keys = live.map((w) => w.key)
    if (deal.shift && !one) return { deal: { ...deal, keys }, say: t('dueOk', { head, day: t('dueShift', { n: deal.shift }) }), ok: t('yesMove') }
    const day = deal.day ?? (deal.shift ? addDays(one!.dueOn ?? today, deal.shift) : undefined)
    if (!day) return { deal, say: t('dueDay', { head }), choices: days(deal, world) }
    const wrong = wrongDay(day, deal, world)
    if (wrong) return wrong
    const name = (d: string) => dayName(lang, d, today, t)
    if (live.every((w) => w.dueOn === day)) return { say: t('dueSame', { head, day: name(day) }), key: one?.key }
    const say = one?.dueOn ? t('dueWas', { head, was: name(one.dueOn), day: name(day) }) : t('dueOk', { head, day: name(day) })
    return { deal: { ...deal, keys, day, shift: undefined }, say, ok: t('yesMove') }
  },
}

const GIVE = / (?:отдай[а-я]*|отдать|отдадим|передай[а-я]*|передать|поруч[а-я]*|назнач[а-я]*|дай|дайте|дать|отправ[а-я]*|пусть|пускай|бер|берчи|бергиле|тапшыр[а-яөүң]*|жөнөт[а-яөүң]*) /
const MAKES = / (?:делает|сделает|доделает|возьмет|взял[а]?|займется|жасайт|жасасын|алат) /
const isCourier = (t: Pick<Tech, 'role'>) => t.role === 'COURIER'
/** Имя техника — не часть названия клиники: перед поиском заказа убираем. */
const without = (text: string, name: string) => { const drop = words(name).map((w) => w.slice(0, Math.max(3, w.length - 1))); return ` ${text.trim().split(' ').filter((w) => !drop.some((d) => w.startsWith(d))).join(' ')} ` }

export const task: Doing<'task'> = {
  hear(said, world) {
    const { text } = said
    if (asks(said)) return undefined
    const courier = / курьер/.test(text) || undefined
    const { day, rest } = dayOf(text, world.today)
    const who = closest(rest, world.techs, (x) => x.name)
    if (!GIVE.test(text) && !(who.length && MAKES.test(text))) return undefined
    const tech = who.length === 1 ? who[0] : undefined
    const which = courier || (tech && isCourier(tech)) ? open : making
    const found = worksIn(tech ? without(rest, tech.name) : rest, world, which)
    if (found.lost != null && (who.length || courier)) return { say: doText(world.lang)('orderNone', { n: found.lost }) }
    if (!who.length && !courier) {
      // «Отдай заказ 5»: готовый — клинике, это состояние; остальное отдают техникам — спросим, кому
      if (!found.works.length || !orders(text) || found.works.every((w) => !making(w)) || / (?:клиник|врач|дарыгер)/.test(text)) return undefined
      if (!/ (?:техник|делать)/.test(text) && closest(rest, world.own.clients, (c) => c.name).length) return undefined
    }
    if (!found.works.length && !orders(text)) return undefined
    return { kind: 'task', ...aimed(found, world), techId: tech?.id, courier: courier || (tech && isCourier(tech)) || undefined, day: day && day >= world.today ? day : undefined, urgent: / (?:срочн|шашыл)/.test(text) || undefined }
  },
  more(deal, { text }, world) {
    const said = answerOf(text)
    const { day, rest } = dayOf(said, world.today)
    const who = closest(rest, world.techs, (x) => x.name)
    const tech = who.length === 1 ? who[0] : undefined
    const courier = / курьер/.test(said) || (tech ? isCourier(tech) : undefined)
    const to = reaim(tech ? without(rest, tech.name) : rest, deal, world, courier ? open : making)
    const urgent = / (?:срочн|шашыл)/.test(said) || undefined
    if (!day && !tech && !to && !urgent && !courier) return undefined
    return { ...deal, ...to, techId: tech?.id ?? (courier && !deal.courier ? undefined : deal.techId), courier: courier ?? deal.courier, day: day ?? deal.day, urgent: urgent ?? deal.urgent }
  },
  show(deal, world) {
    const { lang, techs, extra } = world
    const t = doText(lang)
    const works = aim(deal, world, deal.courier ? open : (w) => making(w) && !w.makers)
    if (!Array.isArray(works)) return works
    const head = headOf(works, world)
    const couriers = techs.filter(isCourier)
    const tech = techs.find((x) => x.id === deal.techId) ?? (deal.courier && couriers.length === 1 ? couriers[0] : undefined)
    const link = { href: '#/team', label: askText(lang)('toTeam') }
    if (!tech) {
      const from = deal.courier ? couriers : techs.filter((x) => x.role === 'TECHNICIAN')
      if (!from.length) return { say: t(deal.courier ? 'noCourier' : 'noTechs'), link }
      return { deal, say: t('giveWho', { head }), choices: [...from].sort((a, b) => a.open - b.open).slice(0, 8).map((x) => ({ label: x.name, deal: { ...deal, techId: x.id } })) }
    }
    const need = works.slice(0, 10).map((w) => `${orderPath(w)}/tasks`)
    if (need.some((path) => !extra?.[path])) return { deal, say: t('looking'), need }
    if (deal.day) { const wrong = wrongDay(deal.day, deal, world); if (wrong) return wrong }
    const more = (deal.day ? t('giveBy', { day: dayName(lang, deal.day, world.today, t) }) : '') + (deal.urgent ? t('giveUrgent') : '')
    const done = { ...deal, techId: tech.id, courier: isCourier(tech) || undefined }
    const plans = works.map((w) => planOf(extra![`${orderPath(w)}/tasks`] as OrderTasks | undefined, tech))
    if (plans.every((p) => p.is === 'has') && !more) return { say: t('giveHas', { head, who: tech.name }), key: works[0]!.key }
    if (plans.every((p) => p.is === 'none')) return { say: t('noStep', { head }), key: works[0]!.key }
    const was = [...new Set(plans.flatMap((p) => p.was ?? []))].join(', ')
    const key = isCourier(tech) ? 'giveCourier' : was ? 'givePass' : 'giveOk'
    return { deal: done, say: t(key, { head, who: tech.name, was, more }), ok: t(isCourier(tech) ? 'yesSend' : was ? 'yesPass' : 'yesGive') }
  },
}

/** Что сделать с заданиями заказа: новое, передать открытое, уже у этого техника — или все этапы сделаны. */
export function planOf(page: OrderTasks | undefined, tech: Pick<Tech, 'id' | 'role'>): { is: 'new' | 'pass' | 'has' | 'none'; task?: OrderTasks['tasks'][number]; was?: string } {
  const mine = (page?.tasks ?? []).filter((x) => !x.proposed && (x.kind === 'DELIVERY') === isCourier(tech) && x.kind !== 'FITTING')
  const live = mine.filter((x) => x.status !== 'DONE')
  const now = live.find((x) => !x.waiting) ?? live[0]
  if (now) return now.techId === tech.id ? { is: 'has', task: now } : { is: 'pass', task: now, was: now.techName }
  return mine.some((x) => x.step != null) ? { is: 'none' } : { is: 'new' }
}

/** Что сделали с заказом — словом: «готовы», «отдали». Первое подошедшее. */
export const STEPS: readonly [RegExp, OwnStatus][] = [
  [/ отдал[аи]? | отдан[аыо]? | отдать | отдай(?:те)? | отгруз| забрал[аи]? | отправил[аи]? | отвез(?:ли|ла)? | берилди | бердик | алып кетти /, 'SHIPPED'],
  [/ примерк| ченөө/, 'FITTING_READY'],
  [/ готов[а-я]* | доделал[аи]? | закончил[аи]? | сделал[аи]? | даяр | бүттү | бүтүрдүк /, 'DONE'],
  [/ начал[аи]? | в работу | баштадык | баштадым /, 'IN_WORK'],
  [/ прими | принять | принимаю | принимаем | приняли | кабыл /, 'ACCEPTED'],
]
export const stepIn = (text: string): OwnStatus | undefined => STEPS.find(([re]) => re.test(text))?.[1]
const EVERY = / (?:все|всё|всех|баары|баарын|бардык|бардыгын) /

/** Один заказ отмечают кнопкой в самом ответе; здесь — сразу несколько: «12 и 15 готовы», «отдали все готовые Улыбки». */
export const stage: Doing<'stage'> = {
  hear(said, world) {
    const { text } = said
    const to = stepIn(text)
    if (!to || asks(said) || / (?:не|еще не|эмес) /.test(text)) return undefined
    const fits = (w: Work) => open(w) && w.stage !== to
    if (EVERY.test(text)) {
      const near = closest(text, [...new Map(world.works.map((w) => [w.clinicKey, w])).values()], (w) => w.clinic)
      const here = world.works.filter((w) => !near.length || near.some((c) => c.clinicKey === w.clinicKey))
      if (to === 'SHIPPED') { const ready = here.filter((w) => w.stage === 'DONE'); return ready.length ? { kind: 'stage', keys: ready.map((w) => w.key), to } : { say: doText(world.lang)('stageNone') } }
      const list = near.length ? here.filter(fits) : to === 'ACCEPTED' ? here.filter((w) => w.stage === 'NEW') : []
      return list.length ? { kind: 'stage', keys: list.map((w) => w.key), to } : undefined
    }
    const found = worksIn(text, world, fits)
    if (found.lost != null && found.works.length) return { say: doText(world.lang)('orderNone', { n: found.lost }) }
    return found.works.length > 1 && !found.several ? { kind: 'stage', keys: found.works.map((w) => w.key), to } : undefined
  },
  more: () => undefined,
  show(deal, world) {
    const t = doText(world.lang)
    const works = byKeys(deal.keys, world).filter((w) => w.stage !== deal.to)
    if (!works.length) return { say: t('stageNone') }
    return { deal: { ...deal, keys: works.map((w) => w.key) }, say: t('stageOk', { status: ownText(world.lang)(deal.to), head: headOf(works, world) }), ok: t('yesMark'), works }
  },
}

const BACK = / (?:верну[а-я]*|возвра[а-я]*|передел[а-я]*|кайтар[а-яөүң]*|кайра жас[а-яөүң]*) /
const REASON: readonly [RegExp, ReworkReason][] = [
  [/ (?:цвет|оттен|түс)/, 'SHADE'], [/ (?:оттиск|слеп|скан|калып)/, 'IMPRESSION'], [/ (?:прикус|завыш|высок|окклюз|тиштем)/, 'BITE'], [/ контакт/, 'CONTACT'],
  [/ (?:скол|слома|трещ|отлом|раскол|разби|сынд|сынып)/, 'BROKEN'], [/ (?:передума|другой вариант|оюн өзгөрт)/, 'CHANGED'], [/ (?:посад|не сел|не сад|туго|болта|балансир|отурб|отуруш)/, 'FIT'], [/ (?:форм[ауеы] |анатом)/, 'SHAPE'],
]
const reasonIn = (text: string) => REASON.find(([re]) => re.test(text))?.[1]
const faultIn = (text: string): ReworkFault | undefined => / (?:наша|наши|наш косяк|мы виноват[а-я]*|биздин ката|биздики) /.test(text) ? 'LAB' : / (?:ошибк[а-я]* (?:клиник|врач)|клиника виновата|врач виноват|их ошибка|клиниканын катасы|дарыгердин катасы)/.test(text) ? 'CLINIC' : undefined
const wasReady = (w: Work) => w.stage === 'FITTING_READY' || w.stage === 'DONE' || w.stage === 'SHIPPED'

export const rework: Doing<'rework'> = {
  hear(said, world) {
    const { text } = said
    if (!BACK.test(text) || asks(said)) return undefined
    const t = doText(world.lang)
    const { day, rest } = dayOf(text, world.today)
    const found = worksIn(rest, world, wasReady)
    if (found.lost != null) return { say: t('orderNone', { n: found.lost }) }
    const list = found.works.length ? found.works : world.about && orders(text) ? byKeys([world.about], world) : []
    if (!list.length) return undefined
    const own = list.filter((w) => w.own)
    if (!own.length) return { say: t('rwTish', { head: headOf(list.slice(0, 1), world) }), key: list[0]!.key }
    const back = own.filter(wasReady)
    if (!back.length) return { say: t('rwEarly', { head: headOf(own.slice(0, 1), world) }), key: own[0]!.key }
    // У клиники много сданного: вернули, скорее всего, одно из последних
    const last = [...back].sort((a, b) => b.number - a.number).slice(0, 6).map((w) => w.key)
    return { kind: 'rework', ...(last.length === 1 ? { keys: last } : { keys: [], from: last }), day: day && day >= world.today ? day : undefined, reason: reasonIn(rest), fault: faultIn(rest) }
  },
  more(deal, { text }, world) {
    const said = answerOf(text)
    const { day, rest } = dayOf(said, world.today)
    const to = reaim(rest, deal, world, wasReady)
    const reason = reasonIn(rest)
    const fault = faultIn(rest)
    if (!day && !to && !reason && !fault) return undefined
    return { ...deal, ...to, day: day ?? deal.day, reason: reason ?? deal.reason, fault: fault ?? deal.fault }
  },
  show(deal, world) {
    const works = aim(deal, world, wasReady)
    if (!Array.isArray(works)) return works
    const { lang, today } = world
    const t = doText(lang)
    const head = headOf(works, world)
    if (!deal.day) return { deal, say: t('rwDay', { head }), choices: days(deal, world) }
    const wrong = wrongDay(deal.day, deal, world)
    if (wrong) return wrong
    const r = reworkText(lang)
    const why = [deal.reason && r(deal.reason).toLowerCase(), deal.fault && r(deal.fault === 'LAB' ? 'byLab' : 'byClinic')].filter(Boolean).join(', ')
    return { deal, say: t('rwOk', { head, why: why && ` (${why})`, day: dayName(lang, deal.day, today, t) }), ok: t('yesWrite') }
  },
}

const WRITE = / (?:запиш[а-я]*|запис(?:ать|ываем|ывай)|добав[а-я]*|созда[а-я]*|оформ[а-я]*|внес(?:и|ем|ти)|открой новый|нов(?:ый|ая|ое|ую) (?:заказ|наряд|работа|работу)|жаз|жазып|жазып кой|жаңы (?:заказ|жумуш)) /
const CAME = / (?:прислал[аи]?|привез(?:ла|ли)?|принес(?:ла|ли)?|заказал[аи]?|жиберди|алып келди|заказ кылды) /
const LATIN: Record<string, string> = { а: 'A', в: 'B', б: 'B', с: 'C', ц: 'C', д: 'D', a: 'A', b: 'B', c: 'C', d: 'D' }

/** «A2», «а3,5», «цвет а 2», «bl2» — цвет по шкале. «А 2» без слова «цвет» — это «а 2 капы». */
export function shadeIn(text: string): { shade?: string; rest: string } {
  const m = / (?:цвет[а-я]* |түс[а-яөүң]* )(bl|бл|[abcdабвсцд]) ?([1-4](?:[.,]5)?)(?= )/.exec(text) ?? / (bl|бл|[abcdабвсцд])-?([1-4](?:[.,]5)?)(?= )/.exec(text)
  if (!m) return { rest: text }
  return { shade: (/^(?:bl|бл)$/.test(m[1]!) ? 'BL' : LATIN[m[1]!]!) + m[2]!.replace(',', '.'), rest: text.replace(m[0], '') }
}

/** Где во фразе начинается каждая работа: «коронка 36 и керамический винир 11» — прилагательное относится к своей работе. */
function parts(text: string): { text: string; kind: (typeof KINDS)[number] }[] {
  const at = KINDS.flatMap((kind) => [...text.matchAll(new RegExp(kind[0].source, 'g'))].map((m) => ({ i: m.index!, kind })))
    // «Коронка на имплант» — одна работа
    .filter(({ i }) => !/ (?:на|под|с|для)$/.test(text.slice(0, i))).sort((a, b) => a.i - b.i)
  return at.map(({ i, kind }, n) => {
    const cut = (from: number, to: number) => {
      const between = text.slice(from, to)
      const word = Math.max(between.lastIndexOf(' и '), between.lastIndexOf(' плюс '), between.lastIndexOf(' еще '), between.lastIndexOf(' жана '))
      const digit = / \d[\d.,-]* (?!.* \d)/.exec(between)
      return from + (word >= 0 ? word : digit ? digit.index + digit[0].length - 1 : to - from)
    }
    const start = n === 0 ? 0 : cut(at[n - 1]!.i + 1, i)
    const end = at[n + 1] ? cut(i + 1, at[n + 1]!.i) : text.length
    return { text: ` ${text.slice(start, end).trim()} `, kind }
  })
}

/** Работы нового заказа: «коронка циркониевая 36 A2 и винир 11 21», «две капы». Название — из прайса; подошло несколько строк — спросим, какая. */
export function worksSaid(text: string, { own }: Pick<AskWorld, 'own'>): AskedWork[] {
  const list = parts(text)
  const works = list.map(({ text: part, kind }): AskedWork => {
    const { shade, rest } = shadeIn(part)
    const rows = own.prices.filter((p) => kind[0].test(plain(p.name)))
    const near = closest(rest, rows, (p) => p.name)
    const from = near.length ? near : rows
    const teeth = askedTeeth(rest)
    const jaws = wholeJaws(rest)
    const units = / (\d{1,2}) (?:шт[а-я]*|единиц[а-я]*|даана[а-я]*) /.exec(rest)?.[1] ?? new RegExp(` (\\d{1,2})(?:[а-я-]*)?${kind[0].source}`).exec(rest)?.[1]
    return {
      work: from.length === 1 ? from[0]!.name : kind[1], pick: from.length > 1 ? from.map((p) => p.name) : undefined, shade: shade ?? '',
      teeth: teeth.length ? teeth.join(', ') : jaws.length ? ownJaws(jaws) : '', units: units && Number(units) > 0 && Number(units) < 11 ? Number(units) : undefined,
    }
  })
  // Цвет назвали один раз на всё: «коронка 36 и винир 11, цвет A2»
  const last = works.at(-1)
  if (last?.shade && works.slice(0, -1).every((w) => !w.shade) && / (?:цвет|түс)/.test(list.at(-1)!.text)) return works.map((w) => ({ ...w, shade: last.shade }))
  if (works.length) return works
  const row = closest(text, own.prices, (p) => p.name)
  return row.length === 1 && words(row[0]!.name).filter((w) => w.length > 3).every((w) => text.includes(` ${w.slice(0, Math.max(4, w.length - 2))}`)) ? [{ work: row[0]!.name, teeth: askedTeeth(text).join(', '), shade: shadeIn(text).shade ?? '' }] : []
}
const ownJaws = (jaws: readonly ('upper' | 'lower')[]) => jaws.length === 2 ? 'обе челюсти' : jaws[0] === 'upper' ? 'верхняя челюсть' : 'нижняя челюсть'

export const linesOf = (deal: DealOf<'order'>): Line[] => deal.works.map((w, i) => ({ ...emptyLine(i), work: w.work, teeth: w.teeth, shade: w.shade, units: w.units == null ? null : String(w.units) }))
/** Срок не назвали — по прайсу: самая долгая работа. */
export function dueOf(deal: DealOf<'order'>, { own, today }: Pick<AskWorld, 'own' | 'today'>): string | undefined {
  const longest = Math.max(0, ...linesOf(deal).map((l) => counted(own, deal.clientId ?? null, l).row?.days ?? 0))
  return deal.day ?? (longest ? addDays(today, longest) : undefined)
}
/** Та же заготовка — формой: что поняли, уже вписано. */
export function orderForm(deal: DealOf<'order'>): string {
  const q = new URLSearchParams()
  const first = deal.works[0]
  const put = (key: string, v?: string | number) => { if (v) q.set(key, String(v)) }
  put('client', deal.clientId); put('work', first?.work); put('teeth', first?.teeth); put('shade', first?.shade); put('due', deal.day)
  return `#/orders/new${q.size ? `?${q}` : ''}`
}
/** «Коронка циркониевая 36, A2; Винир 11, 21». */
export const worksText = (works: readonly AskedWork[]) => works.map((w) => [w.units ? `${w.work} × ${w.units}` : w.work, w.teeth && ` ${w.teeth}`, w.shade && `, ${w.shade}`].filter(Boolean).join('')).join('; ')

const NOTE = /(?:комментарий|примечание|заметка|эскертүү)\s*[:—-]?\s+(.+)$/i
const MARK = /(?:^|\s)(?:метка|метку|метки|код пациента|белги|белгиси)\s*[:—-]?\s*([\p{L}\d][\p{L}\d-]{0,19})/iu
const AT = / (?:к|до|в|саат) (\d{1,2})[:. ](\d{2}) | (?:к|до) (\d{1,2}) (?:час[а-я]*|утра|дня|вечера) /
function atIn(text: string): { at?: string; rest: string } {
  const m = AT.exec(text)
  if (!m) return { rest: text }
  const hour = Number(m[1] ?? m[3]) + (/ (?:дня|вечера) $/.test(m[0]) && Number(m[3]) < 12 ? 12 : 0)
  return hour < 24 && Number(m[2] ?? 0) < 60 ? { at: `${String(hour).padStart(2, '0')}:${m[2] ?? '00'}`, rest: text.replace(m[0], ' ') } : { rest: text }
}
/** Врач: из знакомых этой клинике — или как назвали: «врач Иванова». */
function doctorIn(text: string, raw: string, clientId: number | undefined, { own }: AskWorld): string | undefined {
  const known = closest(text, doctorsOf(own, clientId ?? null), (d) => d)
  if (known.length === 1) return known[0]
  const client = own.clients.find((c) => c.id === clientId)?.name ?? ''
  const said = /(?:врач|врача|доктор|доктора|дарыгер)\s+([А-ЯЁӨҮҢ][\p{L}-]+(?:\s+[А-ЯЁӨҮҢ][\p{L}.-]*)?)/u.exec(raw)?.[1]
  return said && !words(client).some((w) => words(said).includes(w)) ? said : undefined
}

export const order: Doing<'order'> = {
  hear(said, world) {
    const { text } = said
    const writes = WRITE.test(text)
    if ((!writes && !CAME.test(text)) || asks(said)) return undefined
    const note = NOTE.exec(said.raw)?.[1]?.trim()
    const mark = MARK.exec(said.raw)?.[1]
    const head = plain(note ? said.raw.slice(0, NOTE.exec(said.raw)!.index) : said.raw)
    const body = note ? ` ${text.trim().split(' ').slice(0, head.trim().split(' ').length).join(' ')} ` : text
    const { at, rest: timeless } = atIn(body)
    const { day, rest } = dayOf(timeless, world.today)
    const near = closest(rest, world.own.clients, (c) => c.name)
    const works = worksSaid(near.length === 1 ? withoutClient(rest, near[0]!.name) : rest, world)
    if (!works.length && (!writes || !near.length || !/ (?:заказ|наряд|работ|жумуш)/.test(text))) return undefined
    const clientId = near.length === 1 ? near[0]!.id : undefined
    return { kind: 'order', clientId, works, day: day && day >= world.today ? day : undefined, at: day ? at : undefined, doctor: doctorIn(rest, said.raw, clientId, world), mark, note: note && capital(note).slice(0, 200) }
  },
  more(deal, { text, raw }, world) {
    const said = answerOf(text)
    const { at, rest: timeless } = atIn(said)
    const { day, rest } = dayOf(timeless, world.today)
    const near = closest(rest, world.own.clients, (c) => c.name)
    const left = near.length === 1 ? withoutClient(rest, near[0]!.name) : rest
    const { shade, rest: plainLeft } = shadeIn(left)
    const works = [...deal.works]
    const at0 = works.findIndex((w) => w.pick || needsTeeth(w))
    const now = works[at0]
    let heard = false
    if (now?.pick) {
      const pick = closest(left, now.pick, (p) => p)
      const work = pick.length === 1 ? pick[0] : now.pick[Number(/^ (\d) $/.exec(left)?.[1] ?? 0) - 1]
      if (work) { works[at0] = { ...now, work, pick: undefined }; heard = true }
      else if (/ (?:просто|обычн|любая|любую|не важно|жөнөкөй)/.test(left)) { works[at0] = { ...now, pick: undefined }; heard = true }
    }
    const teeth = askedTeeth(plainLeft)
    const jaws = wholeJaws(plainLeft)
    if (!heard && (teeth.length || jaws.length) && works.length) {
      const i = at0 >= 0 ? at0 : works.length - 1
      works[i] = { ...works[i]!, teeth: teeth.length ? teeth.join(', ') : ownJaws(jaws) }
      heard = true
    }
    else if (!heard && now && !now.pick && / (?:не знаю|потом|позже|неизвестн|без зубов|билбейм|кийин)/.test(plainLeft)) { works[at0] = { ...now, noTeeth: true }; heard = true }
    if (shade && works.length) { works[works.length - 1] = { ...works.at(-1)!, shade }; heard = true }
    if (!heard) {
      const more = worksSaid(left, world)
      if (more.length) { works.push(...more); heard = true }
    }
    const mark = MARK.exec(raw)?.[1]
    const clientId = near.length === 1 ? near[0]!.id : undefined
    const doctor = doctorIn(rest, raw, clientId ?? deal.clientId, world)
    if (!heard && !day && !clientId && !mark && !doctor) return undefined
    return { ...deal, works, clientId: clientId ?? deal.clientId, day: day ?? deal.day, at: at ?? deal.at, mark: mark ?? deal.mark, doctor: doctor ?? deal.doctor }
  },
  show(deal, world) {
    const { lang, own, today, money } = world
    const t = doText(lang)
    const form = orderForm(deal)
    const client = own.clients.find((c) => c.id === deal.clientId)
    if (!client) {
      const recent = [...new Set([...own.orders].sort((a, b) => b.number - a.number).map((o) => o.clientId))]
      const list = [...recent.flatMap((id) => own.clients.find((c) => c.id === id) ?? []), ...own.clients.filter((c) => !recent.includes(c.id))].slice(0, 6)
      return { deal, form, say: t('ordWho'), choices: list.map((c) => ({ label: c.name, deal: { ...deal, clientId: c.id } })) }
    }
    if (!deal.works.length) return { deal, form, say: t('ordWork', { who: client.name }), choices: workGroups(own, lang)[0]!.works.slice(0, 6).map((w) => ({ label: w.name, deal: { ...deal, works: [{ work: w.name, teeth: '', shade: '' }] } })) }
    const put = (i: number, w: Partial<AskedWork>): Deal => ({ ...deal, works: deal.works.map((x, n) => n === i ? { ...x, ...w } : x) })
    const i = deal.works.findIndex((w) => w.pick || needsTeeth(w))
    const now = deal.works[i]
    if (now?.pick) return { deal, form, say: t('ordWhich', { work: now.work }), choices: [...now.pick.slice(0, 7).map((work) => ({ label: work, deal: put(i, { work, pick: undefined }) })), { label: t('ordPlain', { work: now.work }), deal: put(i, { pick: undefined }) }] }
    if (now) return { deal, form, say: t('ordTeeth', { work: now.work }), choices: [{ label: t('ordNoTeeth'), deal: put(i, { noTeeth: true }) }] }
    const day = dueOf(deal, world)
    if (!day) return { deal, form, say: t('ordDay'), choices: days(deal, world) }
    const wrong = wrongDay(day, deal, world)
    if (wrong) return { ...wrong, form }
    const total = money ? totalOf(linesOf(deal).map((l) => counted(own, client.id, l))) : null
    const who = deal.doctor ? t('ordDoctor', { who: client.name, doctor: deal.doctor }) : client.name
    return { deal: { ...deal, day }, form, say: t('ordOk', { who, works: worksText(deal.works), day: dayName(lang, day, today, t) + (deal.at ? `, ${deal.at}` : ''), som: total == null ? '' : `, ${somText(total)}` }), ok: t('yesWrite') }
  },
}
const needsTeeth = (w: AskedWork) => !w.noTeeth && !w.units && missing([{ work: w.work, teeth: w.teeth, shade: w.shade }]).some((m) => m.gap === 'teeth')
const withoutClient = (text: string, name: string) => kindIn(plain(name)) ? without(text, name) : text

const TELL = / (?:напиш[а-я]*|сообщ[а-я]*|ответь[а-я]*|скаж[а-я]*|передай[а-я]*|жаз|жазып кой|айт|айтып кой) /
/** Текст сообщения — после двоеточия, «что» или в кавычках; как сказали, так и уйдёт. */
function bodyOf(raw: string): { head: string; text: string } | undefined {
  const m = /[«"“](.{2,})[»"”]\s*$/.exec(raw) ?? /:\s*(.{2,})$/.exec(raw) ?? /,?\s+что(?:бы)?\s+(.{2,})$/i.exec(raw) ?? /\s+деп\s+(.{2,})$/i.exec(raw)
  return m ? { head: raw.slice(0, m.index), text: capital(m[1]!.trim().replace(/[»"”]$/, '')).slice(0, 1000) } : undefined
}

export const message: Doing<'message'> = {
  hear(said, world) {
    if (!TELL.test(said.text)) return undefined
    const body = bodyOf(said.raw)
    if (!body || !TELL.test(plain(body.head))) return undefined
    const head = plain(body.head)
    const found = worksIn(head, world, open)
    if (found.lost != null) return { say: doText(world.lang)('orderNone', { n: found.lost }) }
    // Клинике не из Tish сообщение уходит в WhatsApp: заказ для этого не нужен
    const client = closest(head, world.own.clients, (c) => c.name)
    if (client.length === 1 && !client[0]!.inTish && (found.several || !found.works.length)) return toWhatsapp(client[0]!, body.text, world)
    if (!found.works.length && !client.length && !world.about) return undefined
    return { kind: 'message', ...aimed(found, world), text: body.text }
  },
  more(deal, { text, raw }, world) {
    const to = reaim(text, deal, world, open)
    if (to) return { ...deal, ...to }
    return deal.text ? undefined : { ...deal, text: capital(raw.trim()).slice(0, 1000) }
  },
  show(deal, world) {
    const works = aim(deal, world, open)
    if (!Array.isArray(works)) return works
    const t = doText(world.lang)
    const head = headOf(works, world)
    if (!deal.text) return { deal, say: t('msgText', { head }) }
    const client = world.own.clients.find((c) => c.id === works[0]!.own?.clientId)
    if (client && !client.inTish) return toWhatsapp(client, deal.text, world)
    return { deal, say: t('msgOk', { head, text: deal.text }), ok: t('yesSend') }
  },
}
function toWhatsapp(client: AskWorld['own']['clients'][number], text: string, { lang }: AskWorld): AskAnswer {
  const t = doText(lang)
  return { say: t('msgWa', { who: client.name, text }), link: { href: whatsappUrl(client.phone, text), label: t('msgWaBtn') } }
}
