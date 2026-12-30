import { useEffect, useRef } from 'react'

/**
 * Дописать строку в открытую заметку приёма из другого места карточки (объяснение осложнения, направление). Заметка сама
 * принимает текст в свой черновик — рядом с тем, что врач уже набрал, — и врач сохраняет её обычной кнопкой. Напрямую на сервер
 * не пишем: несохранённый черновик затёр бы такую строку.
 */
const open = new Map<number, (text: string) => void>()

/** Открыта ли заметка этого приёма на правку. */
export function canInsertNote(appointmentId: number | null | undefined): boolean {
  return appointmentId != null && open.has(appointmentId)
}

export function insertNote(appointmentId: number, text: string): boolean {
  const add = open.get(appointmentId)
  add?.(text)
  return add != null
}

/** Заметка принимает строки, пока её можно править. */
export function useNoteInsert(appointmentId: number, add: ((text: string) => void) | null) {
  const last = useRef(add)
  useEffect(() => { last.current = add })
  const on = add != null
  useEffect(() => {
    if (!on) return
    const mine = (text: string) => last.current?.(text)
    open.set(appointmentId, mine)
    return () => { if (open.get(appointmentId) === mine) open.delete(appointmentId) }
  }, [appointmentId, on])
}
