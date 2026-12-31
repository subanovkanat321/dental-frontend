import type { Schemas } from '../../api/client'
import { siteTalk } from '../../labtalk/labTalkIo'
import { somText } from '../../lib/time'
import { getJson, patchJson, sendSite, type SiteProblem } from '../web'
import type { AskAnswer, AskWorld } from './labAsk'
import { byKeys, dayName, type Deal, type DealOf } from './labAskDeal'
import { doText, type DoKey } from './labAskDoTexts'
import { payLeft } from './labAskMoney'
import { taskText } from './labAskMine'
import { askText } from './labAskTexts'
import { headOf, linesOf, planOf, worksText, type OrderTasks } from './labAskOrders'
import type { Act, LabContextValue } from './labContext'
import { orderPath, type MyTasks, type Tech, type Work } from './labData'
import { HELP_API, helpHref } from './labHelpTexts'
import { counted, wasLines, workDraft } from './labLines'
import { newMark } from './labMark'
import { moneyText } from './labMoneyTexts'
import { ownText, type OwnOrder } from './labOwnTexts'
import { ownClinicHref, ownOrderHref, techHref } from './labRoute'
import { priceBody, priceDraft } from './labStages'
import { teamText } from './labTeamTexts'
import { ownUnits, unitsOf } from './labUnits'

/**
 * Согласились — делаем: те же запросы, что и у кнопок кабинета, поэтому права, суммы и сроки проверяет сервер. Ответ — «Записал …»
 * со ссылкой; не вышло — null: почему, покажет кабинет, а окно оставит «Да», чтобы попробовать снова.
 */
type Reply = { status: number; problem: SiteProblem | null }
type Doer = Pick<LabContextValue, 'act' | 'move'>
type T = (key: DoKey, vars?: Record<string, string | number>) => string
type Done = (ok: boolean, answer: () => AskAnswer) => AskAnswer | null

const post = (path: string, body?: unknown) => sendSite('POST', path, body)
const fine = (r: Reply) => r.status >= 200 && r.status < 300
/** По одному: не вышел один — дальше не идём, причину покажет кабинет. */
async function each<X>(list: readonly X[], run: (x: X) => Promise<Reply>): Promise<Reply> {
  let last: Reply = { status: 200, problem: null }
  for (const x of list) {
    last = await run(x)
    if (!fine(last)) return last
  }
  return last
}

export async function runDeal(deal: Deal, world: AskWorld, mine: MyTasks | null, { act, move }: Doer): Promise<AskAnswer | null> {
  const t = doText(world.lang)
  const done: Done = (ok, answer) => ok ? answer() : null
  const { own, techs, lang, today } = world
  switch (deal.kind) {
    case 'expense': {
      const ok = await act(() => post('/web/l/expenses', { som: deal.som, category: deal.category, spentOn: deal.day, note: deal.note }))
      return done(ok, () => ({ say: t('expDone', { som: somText(deal.som!), what: deal.note ?? moneyText(lang)(deal.category!) }), link: { href: '#/money', label: moneyText(lang)('expenses') } }))
    }
    case 'pay': {
      const order = own.orders.find((o) => o.id === deal.orderId)
      const client = own.clients.find((c) => c.id === (order?.clientId ?? deal.clientId))!
      const ok = await act(() => post(order ? `/web/l/own/orders/${order.id}/paid` : `/web/l/own/clients/${client.id}/pay`, { som: deal.som }))
      return done(ok, () => ({ say: t('payDone', { who: client.name, som: somText(deal.som!), left: payLeft(client, deal.som!, t) }), link: { href: ownClinicHref(client.id), label: client.name }, about: client.name }))
    }
    case 'payout': return payout(deal, techs.find((x) => x.id === deal.techId)!, act, t, done)
    case 'price': {
      const row = own.prices.find((p) => p.id === deal.id)!
      const ok = await act(() => sendSite('PUT', `/web/l/prices/${row.id}`, priceBody({ ...priceDraft(row), price: String(deal.som) })))
      return done(ok, () => ({ say: t('prDone', { name: row.name, som: somText(deal.som!) }), link: { href: `#/prices/${row.id}`, label: row.name } }))
    }
    case 'due': {
      const works = byKeys(deal.keys, world)
      const dayFor = (w: Work) => deal.day ?? shifted(w.dueOn ?? today, deal.shift ?? 0)
      const ok = await act(() => each(works, (w) => moveDue(w, dayFor(w), world, deal.at)))
      const day = deal.day ? dayName(lang, deal.day, today, t) + (deal.at ? `, ${deal.at}` : '') : t('dueShift', { n: deal.shift ?? 0 })
      return done(ok, () => ({ say: t('dueDone', { head: headOf(works, world), day }), works, key: works.length === 1 ? works[0]!.key : undefined }))
    }
    case 'task': {
      const works = byKeys(deal.keys, world)
      const tech = techs.find((x) => x.id === deal.techId)!
      const ok = await act(() => each(works, (w) => give(w, tech, deal, world)))
      return done(ok, () => ({ say: deal.same ? t('giveSet', { head: headOf(works, world), who: tech.name, more: (deal.day ? t('giveBy', { day: dayName(lang, deal.day, today, t) }) : '') + (deal.urgent ? t('giveUrgent') : '') }) : t(tech.role === 'COURIER' ? 'giveSent' : 'giveDone', { head: headOf(works, world), who: tech.name }), works, key: works.length === 1 ? works[0]!.key : undefined }))
    }
    case 'stage': {
      const works = byKeys(deal.keys, world)
      for (const w of works) if (!await move(w, deal.to)) return null
      return { say: t('stageDone', { status: ownText(lang)(deal.to), head: headOf(works, world) }), works, key: works.length === 1 ? works[0]!.key : undefined }
    }
    case 'rework': {
      const [w] = byKeys(deal.keys, world)
      const ok = await act(() => post(`${orderPath(w!)}/rework`, { dueOn: deal.day, reason: deal.reason, fault: deal.fault }))
      return done(ok, () => ({ say: t('rwDone', { head: headOf([w!], world), day: dayName(lang, deal.day!, today, t) }), works: [w!], key: w!.key }))
    }
    case 'order': return order(deal, world, act, t, done)
    case 'message': {
      const [w] = byKeys(deal.keys, world)
      const ok = await act(async () => {
        const said = await siteTalk(`${orderPath(w!)}/messages`).say(deal.text!, null)
        return said.talk ? { status: 200, problem: null } : { status: said.offline ? 0 : 422, problem: { detail: said.error } as SiteProblem }
      })
      return done(ok, () => ({ say: t('msgDone', { head: headOf([w!], world) }), works: [w!], key: w!.key }))
    }
    case 'stock': {
      const item = world.stock!.find((i) => i.id === deal.itemId)!
      const left = deal.move === 'COUNT' ? deal.qty! : item.qty + (deal.move === 'IN' ? deal.qty! : -deal.qty!)
      const ok = await act(() => post(`/web/l/stock/${item.id}/moves`, { kind: deal.move, qty: deal.qty, som: deal.som }))
      return done(ok, () => ({ say: t('stDone', { name: item.name, left: `${left} ${item.unit}` }), link: { href: `#/stock?item=${item.id}`, label: item.name } }))
    }
    case 'client': {
      let id: number | undefined
      const ok = await act(async () => {
        const r = await sendSite<Schemas['LabClientViewsClient']>('POST', '/web/l/own/clients', { name: deal.name, phone: deal.phone })
        id = r.data?.id
        return r
      })
      return done(ok, () => ({ say: t('clDone', { name: deal.name! }), link: id ? { href: ownClinicHref(id), label: deal.name! } : undefined }))
    }
    case 'person': {
      let id: number | undefined
      const ok = await act(async () => {
        const r = await sendSite<Tech>('POST', '/web/l/team', { name: deal.name, phone: deal.phone, role: deal.role, seesMoney: false })
        id = r.data?.id
        return r
      })
      return done(ok, () => ({ say: `${t('peDone', { role: teamText(lang)(deal.role), name: deal.name! })} ${t('peInvite')}`, link: id ? { href: techHref(id), label: deal.name! } : undefined }))
    }
    case 'support': {
      const ok = await act(() => post(`${HELP_API}/questions`, { text: deal.text }))
      return done(ok, () => ({ say: t('suDone'), link: { href: helpHref(), label: t('toHelp') } }))
    }
    case 'mine': {
      const ids = deal.all ?? [deal.taskId!]
      const list = [...mine!.tasks, ...mine!.free].filter((y) => ids.includes(y.id))
      const ok = await act(() => each(list, ({ id }) => deal.act === 'BACK' ? sendSite('DELETE', `/web/l/tasks/${id}`) : deal.act === 'TAKE' ? post(`/web/l/tasks/${id}/take`) : post(`/web/l/tasks/${id}/status`, { status: deal.act === 'DONE' ? 'DONE' : 'IN_WORK' })))
      const x = list[0]!
      return done(ok, () => ({ say: t(`mi${deal.act}d`, { what: list.map((y) => taskText(y, lang)).join('; ') }),
        link: deal.act === 'BACK' ? undefined : list.length > 1 ? { href: '#/mine', label: askText(lang)('toMine') } : { href: `#/mine/${x.id}`, label: t('task', { n: x.number, work: x.work }) } }))
    }
    case 'shift': {
      const ok = await act(() => post(`/web/l/shifts/${deal.techId}`, { came: deal.came }))
      return done(ok, () => ({ say: t(deal.came ? 'shInDone' : 'shOutDone') }))
    }
  }
}

const shifted = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10)

async function payout(deal: DealOf<'payout'>, tech: Tech, act: Act, t: T, done: Done): Promise<AskAnswer | null> {
  const path = `/web/l/team/${tech.id}`
  const ok = await act(() => deal.what === 'ALL' ? post(`${path}/pay`, { som: deal.som, advanceSom: deal.held ?? 0 })
    : post(`${path}/payouts`, { kind: deal.what, som: deal.som, month: deal.month, advanceSom: deal.what === 'SALARY' ? deal.held ?? 0 : undefined }))
  const som = deal.som! - (deal.held ?? 0)
  return done(ok, () => ({ say: t('outDone', { who: tech.name, what: t(deal.what), som: somText(som) }), link: { href: techHref(tech.id), label: tech.name } }))
}

/** Срок: свой заказ сохраняем целиком, как он есть; у наряда из Tish меняется только срок лаборатории — цену и комментарий возвращаем. */
async function moveDue(w: Work, dueOn: string, { own }: AskWorld, at?: string): Promise<Reply> {
  if (w.own) {
    const o = w.own
    const works = wasLines(own, o).map((l) => workDraft(l, counted(own, o.clientId, l)))
    return patchJson(`/web/l/own/orders/${o.id}`, { works, mark: o.mark, note: o.note, dueAt: at ?? o.dueAt, dueOn })
  }
  const { status, data } = await getJson<Schemas['LabLinkViewsPage']>(orderPath(w))
  if (!data) return { status, problem: null }
  return patchJson(orderPath(w), { status: null, dueOn, priceSom: data.priceSom ?? null, comment: data.comment ?? null })
}

/** Отдать работу: открытое задание передаём (операция и ставка — прежние, если ставки нового техника не знаем), иначе заводим новое. */
async function give(w: Work, tech: Tech, deal: DealOf<'task'>, { lang }: AskWorld): Promise<Reply> {
  const path = `${orderPath(w)}/tasks`
  const { status, data } = await getJson<OrderTasks>(path)
  if (!data) return { status, problem: null }
  const plan = planOf(data, tech)
  const rateOf = (operation?: string) => {
    const fit = data.rates.filter((r) => (r.operation ?? '').trim().toLowerCase() === (operation ?? '').trim().toLowerCase())
    return (fit.find((r) => r.techId === tech.id) ?? fit[0])?.rateSom
  }
  if (plan.is === 'none') return { status: 200, problem: null }
  if (plan.task) {
    const was = plan.task
    if (plan.is === 'has' && !deal.day && !deal.urgent) return { status: 200, problem: null }
    const rate = plan.is === 'has' ? was.rateSom : data.rates.find((r) => r.techId === tech.id && (r.operation ?? '') === (was.operation ?? ''))?.rateSom ?? was.rateSom
    return patchJson(`/web/l/task/${was.id}`, { techId: tech.id, operation: was.operation, units: was.units, rateSom: rate, dueOn: deal.day ?? was.dueOn, urgent: deal.urgent ?? was.urgent })
  }
  const courier = tech.role === 'COURIER'
  const operation = courier ? teamText(lang)('carry') : undefined
  const units = courier ? 1 : w.own ? ownUnits(w.own.works) : unitsOf((await getJson<Schemas['LabLinkViewsPage']>(orderPath(w))).data ?? {})
  return post(path, { techId: tech.id, operation, units, rateSom: rateOf(operation), dueOn: deal.day ?? (courier ? undefined : w.dueOn), urgent: deal.urgent })
}

async function order(deal: DealOf<'order'>, world: AskWorld, act: Act, t: T, done: Done): Promise<AskAnswer | null> {
  const { own, lang, today } = world
  let made: OwnOrder | null = null
  const ok = await act(async () => {
    const works = linesOf(deal).map((l) => workDraft(l, counted(own, deal.clientId!, l)))
    const r = await sendSite<OwnOrder>('POST', '/web/l/own/orders', { clientId: deal.clientId, doctor: deal.doctor, mark: deal.mark ?? newMark(own.orders.map((o) => o.mark)), dueOn: deal.day, dueAt: deal.at, note: deal.note, works })
    made = r.data
    return r
  })
  return done(ok, () => {
    const { id, number } = made!
    return { say: t('ordDone', { n: number, who: own.clients.find((c) => c.id === deal.clientId)!.name, works: worksText(deal.works), day: dayName(lang, deal.day!, today, t) }), link: { href: ownOrderHref(id), label: `№ ${number}` }, key: `own-${id}` }
  })
}
