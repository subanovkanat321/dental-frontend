import { useCallback, useEffect } from 'react'

import { openTalk } from '../lib/helpChat'
import { startVisitTalk } from '../schedule/talk/open'
import { VOICE_NAME } from './persona'
import { appSpeaker } from './speaker'
import { useTalking, useWake, useWakeSetting } from './useWake'
import { setWakeEnabled } from './wake'
import './wake.css'

/**
 * Значок «микрофон ждёт имя» — виден всегда, пока вызов голосом включён: и сотрудник, и пациент в кабинете знают, что микрофон
 * работает. Нажатие выключает. Пока идёт разговор, не слушаем.
 */
export function WakeIndicator() {
  const talking = useTalking()
  const enabled = useWakeSetting()
  // Открыта карточка приёма — говорят о нём: её разговор, а не общий чат
  const heard = useCallback(() => { if (!startVisitTalk()) openTalk() }, [])
  const listening = useWake(talking, heard)
  // Голос ответа браузер разрешает только после нажатия — «будим» звук первым же нажатием
  useEffect(() => {
    if (!enabled) return
    const unlock = () => appSpeaker().unlock()
    window.addEventListener('pointerdown', unlock, { once: true })
    return () => window.removeEventListener('pointerdown', unlock)
  }, [enabled])
  if (!listening) return null
  return (
    <button type="button" className="wake-chip" title="Нажмите, чтобы выключить"
      onClick={() => setWakeEnabled(false)}>
      <span className="wake-dot" aria-hidden="true" />Скажите «{VOICE_NAME}»
    </button>
  )
}
