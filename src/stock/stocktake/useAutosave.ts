import { useCallback, useEffect, useRef, useState } from 'react'

import type { ApiError } from '../../api/client'

export type SaveState = 'idle' | 'dirty' | 'saving' | 'saved' | 'error'

/** Через сколько после последней цифры уходит сохранение: человек успевает набрать «12», а не «1» и «12». */
export const SAVE_DELAY_MS = 700

/**
 * Автосохранение черновика: очередь «строка → значение», один запрос за раз. Ввёл цифру — через {@link SAVE_DELAY_MS}
 * уходит всё накопленное; пока запрос в пути, новые правки ждут и уходят следующим. Не сохранилось (нет связи) — правки
 * возвращаются в очередь (если строку не правили ещё раз) и уйдут с «Повторить» или со следующей цифрой.
 * Экран закрыли или свернули приложение — очередь уходит сразу, не дожидаясь паузы.
 *
 * @param send сохранить пачку; ответ сервера забирает вызывающий (подставляет в лист)
 * @returns put — положить правку; flush — сохранить сейчас и дождаться (true — всё сохранено)
 */
export function useAutosave<T>(send: (items: Map<number, T>) => Promise<void>) {
  const queue = useRef(new Map<number, T>())
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const inFlight = useRef<Promise<boolean> | null>(null)
  const sender = useRef(send)
  const [state, setState] = useState<SaveState>('idle')
  const [error, setError] = useState<ApiError | null>(null)
  useEffect(() => {
    sender.current = send
  })

  const flush = useCallback(async (): Promise<boolean> => {
    clearTimeout(timer.current)
    // Запрос в пути — ждём его: два сохранения одной строки не должны обогнать друг друга
    while (inFlight.current) await inFlight.current
    if (!queue.current.size) return true
    const items = queue.current
    queue.current = new Map()
    setState('saving')
    const run = sender.current(items).then(() => {
      setError(null)
      setState(queue.current.size ? 'dirty' : 'saved')
      return true
    }, (e: ApiError) => {
      // Что не сохранилось и с тех пор не правили — обратно в очередь
      for (const [line, value] of items) if (!queue.current.has(line)) queue.current.set(line, value)
      setError(e)
      setState('error')
      return false
    }).finally(() => {
      inFlight.current = null
    })
    inFlight.current = run
    return run
  }, [])

  const put = useCallback((line: number, value: T) => {
    queue.current.set(line, value)
    setState((s) => (s === 'saving' ? s : 'dirty'))
    clearTimeout(timer.current)
    timer.current = setTimeout(() => void flush(), SAVE_DELAY_MS)
  }, [flush])

  /** Забыть несохранённое: документ уже провели или отменили с другого устройства — сохранять некуда. */
  const drop = useCallback(() => {
    clearTimeout(timer.current)
    queue.current = new Map()
  }, [])

  useEffect(() => {
    // Свернули приложение, заблокировали телефон — последняя цифра не должна ждать паузы
    const onHide = () => {
      if (document.visibilityState === 'hidden') void flush()
    }
    // Связь вернулась — посчитанное без неё уходит само
    const onOnline = () => void flush()
    document.addEventListener('visibilitychange', onHide)
    window.addEventListener('online', onOnline)
    return () => {
      document.removeEventListener('visibilitychange', onHide)
      window.removeEventListener('online', onOnline)
      void flush()
    }
  }, [flush])

  return { put, flush, drop, state, error }
}
