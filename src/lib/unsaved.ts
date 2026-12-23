import { useEffect, useRef, useState } from 'react'

import { useSectionActive } from './section'
import { telegram } from './telegram'

/**
 * Несохранённые изменения в формах «Настроек». Форма с правками записывает себя сюда (useDirty), а
 * «назад» пункта или карточки (SubHeader, useClose, ✕) спрашивает confirmLeave() перед уходом.
 * Считаются только формы раздела на экране: App держит разделы живыми, и правки в скрытом разделе
 * никуда не пропадут — переход между разделами не спрашиваем.
 */
const dirtyForms = new Set<object>()
/** Открытые панели выбора (время): свайп по ним не должен закрыть Mini App — Telegram спросит «закрыть?» */
const closingGuards = new Set<object>()

export const LEAVE_TEXT = 'Есть несохранённые изменения — выйти без сохранения?'

function syncTelegram() {
  // Закрыть Mini App свайпом вниз с несохранённым — Telegram сам спросит «закрыть?»
  const app = telegram()
  try {
    if (dirtyForms.size || closingGuards.size) app?.enableClosingConfirmation?.()
    else app?.disableClosingConfirmation?.()
  } catch {
    // старый клиент Telegram без подтверждения закрытия — просто не спросит
  }
}

/**
 * Пока `on` (открыта панель выбора времени), закрыть Mini App свайпом можно только через
 * «закрыть?» Telegram. Общий счёт с несохранёнными формами: закрыли панель — подтверждение
 * остаётся, если в разделе есть несохранённые правки. На «назад» (confirmLeave) не влияет.
 */
export function useClosingGuard(on: boolean): void {
  useEffect(() => {
    if (!on) return
    const token = {}
    closingGuards.add(token)
    syncTelegram()
    return () => {
      closingGuards.delete(token)
      syncTelegram()
    }
  }, [on])
}

/** Отметить форму «есть правки», пока dirty и раздел на экране. */
export function useUnsaved(dirty: boolean): void {
  const visible = useSectionActive()
  const on = dirty && visible
  useEffect(() => {
    if (!on) return
    const token = {}
    dirtyForms.add(token)
    syncTelegram()
    return () => {
      dirtyForms.delete(token)
      syncTelegram()
    }
  }, [on])
}

/** Есть ли несохранённые правки в разделе на экране (без вопроса): тихое обновление их ждёт. */
export function hasUnsaved(): boolean {
  return dirtyForms.size > 0
}

/** Можно уходить: правок нет или человек согласился их бросить. */
export function confirmLeave(): boolean {
  return dirtyForms.size === 0 || window.confirm(LEAVE_TEXT)
}

/** onLeave, который сначала спрашивает про несохранённое. */
export function guarded(onLeave: () => void): () => void {
  return () => {
    if (confirmLeave()) onLeave()
  }
}

/**
 * Закрытие окна с формой (Sheet, TaskDialog): фон, Esc, свайп и ✕ спросят, если в самом окне есть введённое. Правки формы
 * под окном не в счёт — она остаётся на месте. Сохранили или нажали «Отмена» — форма зовёт свой onClose, без вопроса.
 */
export function useAskLeave(dirty: boolean, onClose: () => void): () => void {
  useUnsaved(dirty)
  return () => {
    if (!dirty || window.confirm(LEAVE_TEXT)) onClose()
  }
}

/** Отличается ли введённое от того, с чем форма открылась (JSON). */
export function useChanged(value: unknown): boolean {
  const json = JSON.stringify(value)
  const [first] = useState(json)
  return json !== first
}

/**
 * Есть ли правки: сравниваем текущее значение формы с сохранённым (JSON). commit() — «сохранили»:
 * текущее становится новой точкой отсчёта (форма не пересоздаётся после ответа сервера).
 */
export function useDirty(value: unknown): { dirty: boolean; commit: () => void } {
  const json = JSON.stringify(value)
  const [base, setBase] = useState(json)
  const latest = useRef(json)
  useEffect(() => {
    latest.current = json
  })
  const dirty = json !== base
  useUnsaved(dirty)
  return { dirty, commit: () => setBase(latest.current) }
}
