import { useEffect, useRef } from 'react'

import { playNotice, unlockSound } from '../welcome/buzz'

/**
 * Свой звук Tish в открытом приложении: число непрочитанных в колокольчике выросло (новая запись, заявка, вопрос пациента) —
 * короткое «вжж» бормашины ({@link playNotice}; выключатель — «Настройки → Звук уведомлений»). Первая загрузка и
 * уменьшение (прочитали) — тишина. Телефон даёт звук только после касания экрана — будим звук при первом касании.
 */
export function useNoticeSound(unread: number | undefined): void {
  const before = useRef<number | null>(null)
  useEffect(() => unlockSound(), [])
  useEffect(() => {
    if (unread == null) return
    if (before.current != null && unread > before.current) playNotice()
    before.current = unread
  }, [unread])
}
