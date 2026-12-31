import { useEffect, useRef } from 'react'

/**
 * Какой разговор приёма сейчас на экране. Назвали имя («Альтрон») при открытой карточке приёма — врач говорит об этом
 * пациенте: начинается разговор карточки, а не общий чат (voice/WakeIndicator).
 */
const open: (() => void)[] = []

/** Карточка приёма готова слушать: `start` — начать разговор; null — слушать нечем или уже идёт. */
export function useVisitTalkOnScreen(start: (() => void) | null): void {
  const last = useRef(start)
  useEffect(() => { last.current = start })
  const on = start != null
  useEffect(() => {
    if (!on) return
    const mine = () => last.current?.()
    open.push(mine)
    return () => { open.splice(open.indexOf(mine), 1) }
  }, [on])
}

/** Начать разговор открытой карточки; false — карточки приёма на экране нет. */
export function startVisitTalk(): boolean {
  const start = open.at(-1)
  start?.()
  return start != null
}

/**
 * Незаписанное: врач сказал, список на экране, а «Записать» не нажали. «Приём состоялся» сначала предложит записать —
 * иначе сказанное пропало бы вместе с закрытой карточкой.
 */
export type TalkDraft = { what: string; store: () => Promise<unknown> }

const drafts = new Map<number, TalkDraft>()

export function useTalkDraft(appointmentId: number, draft: TalkDraft | null): void {
  useEffect(() => {
    if (draft) drafts.set(appointmentId, draft)
    else drafts.delete(appointmentId)
    return () => { drafts.delete(appointmentId) }
  })
}

/** Что сказали «Альтрону» об этом приёме и ещё не записали; null — нечего. */
export function talkDraft(appointmentId: number): TalkDraft | null {
  return drafts.get(appointmentId) ?? null
}
