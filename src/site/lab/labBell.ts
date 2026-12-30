import type { LabData, Work } from './labData'
import { making, toTell, whenOf } from './labData'
import type { LabIconName } from './LabIcon'
import type { moreText } from './labMoreTexts'
import { communityHref, ordersHref } from './labRoute'
import type { LabChannel } from './useLabChannels'

type Key = Parameters<ReturnType<typeof moreText>>[0]
/** quiet — к сведению: в число на колокольчике не входит */
export type Notice = { key: Key; icon: LabIconName; tone: string; n: number; href: string; works?: Work[]; bad?: boolean; quiet?: boolean }

/** Колокольчик: всё, что ждёт человека, из уже загруженных данных — отдельного списка на сервере нет, поэтому и «прочитано» не нужно. */
export function noticesOf(data: LabData, works: Work[], channels: LabChannel[], today: string, lab: boolean): Notice[] {
  const of = (key: Key, icon: LabIconName, tone: string, list: Work[], href: string, more: Partial<Notice> = {}): Notice => ({ key, icon, tone, n: list.length, works: list, href, ...more })
  const due = (when: string) => works.filter((w) => making(w) && !toTell(w) && whenOf(w.dueOn, today) === when)
  const tasks = data.mine?.tasks.filter((t) => t.live && t.status === 'NEW' && !t.waiting).length ?? 0
  const talk = channels.reduce((n, c) => n + c.unread, 0)
  const all: Notice[] = [
    ...(lab ? [
      of('asked', 'chat', 'clinics', works.filter((w) => w.unread > 0), '#/orders'),
      of('fresh', 'inbox', 'orders', works.filter((w) => w.stage === 'NEW'), ordersHref({ show: 'NEW' })),
      of('late', 'clock', 'owed', due('late'), ordersHref({ show: 'late' }), { bad: true }),
      of('today', 'clock', 'orders', due('today'), ordersHref({ day: today }), { quiet: true }),
      of('tell', 'box', 'money', works.filter(toTell), '#/orders'),
      { key: 'proposed', icon: 'team', tone: 'team', n: data.techs.reduce((n, t) => n + t.proposed, 0), href: '#/team' },
      { key: 'stock', icon: 'stock', tone: 'owed', n: data.own.stockLow ?? 0, href: '#/stock' },
    ] satisfies Notice[] : []),
    { key: 'tasks', icon: 'mine', tone: 'home', n: tasks, href: '#/mine' },
    { key: 'talk', icon: 'chat', tone: 'team', n: talk, href: communityHref(), quiet: true },
  ]
  return all.filter((x) => x.n > 0)
}

export const bellCount = (list: Notice[]) => list.reduce((n, x) => n + (x.quiet ? 0 : x.n), 0)
