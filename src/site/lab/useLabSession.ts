import { useCallback, useEffect, useRef, useState } from 'react'

import type { Schemas } from '../../api/client'
import { rememberDoor } from '../../lib/door'
import { telegram } from '../../lib/telegram'
import { getJson, sendSite } from '../web'
import { enterByTelegram } from './labTelegram'
import type { Cabinet, LabData, MyTasks, Own } from './labData'

type Login = Schemas['LabLinkViewsLogin']
export type Session =
  | { kind: 'loading' }
  | { kind: 'login'; note?: 'expired' | 'loginOffline'; text?: string }
  | { kind: 'waiting'; link: string }
  | { kind: 'ok'; data: LabData; offline: boolean }

/** Как часто спрашиваем, поделился ли человек номером в боте. */
const POLL_MS = 2500
/** Открытый кабинет сам подхватывает новые наряды и отметки техников. */
const REFRESH_MS = 60_000

/**
 * Пока сервер обновляется, новая страница минуту получает ответ прежней версии — без «своих цен» клиник (V582). Нет — значит, всё по прайсу:
 * иначе «Новый заказ» падал целиком (отчёт с прода 2026-12-29).
 */
const complete = (own: Own | null): Own | null => own && { ...own, clients: own.clients.map((c) => ({ ...c, prices: (c.prices as typeof c.prices | undefined) ?? [] })) }

/** Не ответил сервер или сеть — это не «вышли»: показываем прежнее. */
const temporary = (status: number) => status === 0 || status === 429 || status >= 500

/**
 * Вход и данные кабинета лаборатории. Вход — HttpOnly-cookie только для /web/l (V547 бэкенда): номер в адрес и localStorage не
 * пишем. Все данные кабинета — четыре небольших ответа; экраны считают из них, а не ходят на сервер сами.
 */
export function useLabSession() {
  const [view, setView] = useState<Session>({ kind: 'loading' })
  const [busy, setBusy] = useState(false)
  // Номер последнего запроса или правки: ответ, который начали раньше, устарел и не затирает новое
  const turn = useRef(0)

  const load = useCallback(async () => {
    const mine = ++turn.current
    const [cabinet, own, team, tasks] = await Promise.all([getJson<Cabinet>('/web/l/my'), getJson<Own>('/web/l/own'), getJson<Schemas['LabTeamViewsTeam']>('/web/l/team'), getJson<MyTasks>('/web/l/tasks')])
    if (mine !== turn.current) return
    setView((was) => {
      if (!cabinet.data && !temporary(cabinet.status)) return { kind: 'login' }
      const before = was.kind === 'ok' ? was.data : null
      const next = { cabinet: cabinet.data ?? before?.cabinet, own: complete(own.data) ?? before?.own, techs: team.data?.techs ?? before?.techs, mine: tasks.data ?? before?.mine ?? null }
      if (!next.cabinet || !next.own || !next.techs) return { kind: 'login', note: 'loginOffline' }
      return { kind: 'ok', data: { cabinet: next.cabinet, own: next.own, techs: next.techs, mine: next.mine }, offline: !cabinet.data }
    })
  }, [])

  /** Показать правку сразу, не дожидаясь сервера; запрошенное раньше уже не затрёт её. */
  const patch = useCallback((change: (data: LabData) => LabData) => {
    turn.current++
    setView((was) => was.kind === 'ok' ? { ...was, data: change(was.data) } : was)
  }, [])

  /** Спросить сервер, вошли ли; wasWaiting — ждали кнопку, и вход пропал: время вышло. */
  const check = useCallback((wasWaiting: boolean) => getJson<Login>('/web/l/login').then(async ({ status, data }) => {
    if (data?.state === 'done') return load()
    if (data?.state === 'waiting' && data.link) return setView({ kind: 'waiting', link: data.link })
    if (wasWaiting && !data) return
    // Открыли из бота, а этот Telegram номер уже подтверждал — второй раз не спрашиваем
    if (!wasWaiting && data && await enterByTelegram()) return load()
    setView({ kind: 'login', note: status === 0 ? 'loginOffline' : wasWaiting ? 'expired' : undefined })
  }), [load])

  useEffect(() => { void check(false) }, [check])

  // Кнопка меню бота в следующий раз откроет кабинет, а не запись пациента
  const inside = view.kind === 'ok'
  useEffect(() => { if (inside && telegram()) rememberDoor('lab') }, [inside])

  // Ждём кнопку в боте — спрашиваем часто; кабинет открыт — раз в минуту. Вернулись на вкладку — сразу
  const every = view.kind === 'waiting' ? POLL_MS : view.kind === 'ok' ? REFRESH_MS : 0
  useEffect(() => {
    if (!every) return
    const poll = () => {
      if (document.visibilityState === 'visible') void (every === POLL_MS ? check(true) : load())
    }
    const timer = setInterval(poll, every)
    document.addEventListener('visibilitychange', poll)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', poll)
    }
  }, [every, check, load])

  /** @param name регистрация (V560): название лаборатории; без него — обычный вход */
  const login = async (name?: string) => {
    setBusy(true)
    const { status, data, problem } = await sendSite<Login>('POST', '/web/l/login', name ? { labName: name } satisfies Schemas['LabLinkViewsLoginStart'] : undefined)
    setBusy(false)
    if (data?.link) return setView({ kind: 'waiting', link: data.link })
    setView({ kind: 'login', note: 'loginOffline', text: status === 0 ? undefined : problem?.errors?.[0]?.message ?? problem?.detail })
  }

  /** Вышли — true. Без связи вход на сервере остался — не делаем вид, что вышли. */
  const logout = async (): Promise<boolean> => {
    setBusy(true)
    const { status } = await sendSite('DELETE', '/web/l/login')
    setBusy(false)
    if (status === 204) {
      turn.current++
      setView({ kind: 'login' })
    } else if (view.kind === 'waiting') setView({ kind: 'login', note: 'loginOffline' })
    return status === 204
  }

  return { view, busy, login, logout, load, patch }
}
