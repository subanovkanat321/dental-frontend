import { useEffect, useRef } from 'react'

import type { WorkFlush } from '../lib/workSave'

/**
 * Несохранённые черновики приёма — набранная руками заметка, назначения. «Альтрон» дописывает к сохранённому: если рядом
 * остался черновик, его потом сохранили бы поверх — и надиктованное пропало бы. Поэтому перед записью «Альтрона» черновики
 * сохраняются сами, тем же запросом, что и их кнопка «Сохранить».
 */
const drafts = new Map<string, WorkFlush>()

/** flush — есть что сохранить; null — черновика нет. */
export function useVisitDraft(appointmentId: number, key: string, flush: WorkFlush | null): void {
  const last = useRef(flush)
  useEffect(() => { last.current = flush })
  const on = flush != null
  useEffect(() => {
    if (!on) return
    const id = `${appointmentId}:${key}`
    const mine: WorkFlush = () => last.current?.() ?? Promise.resolve()
    drafts.set(id, mine)
    return () => { if (drafts.get(id) === mine) drafts.delete(id) }
  }, [appointmentId, key, on])
}

/** Сохранить черновики этого приёма; не сохранился — ошибка (показать её, а «Альтрону» пока не писать). */
export async function flushVisitDrafts(appointmentId: number): Promise<void> {
  const own = `${appointmentId}:`
  for (const [id, flush] of [...drafts]) if (id.startsWith(own)) await flush()
}
