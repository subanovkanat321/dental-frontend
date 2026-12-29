import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import { api, unwrap } from '../../api/client'
import { haptic } from '../../lib/telegram'
import { useSharePhone } from '../app/useSharePhone'
import type { T } from '../i18n'

type Result = 'found' | 'none' | 'needPhone' | 'failed'

/**
 * «Уже лечились в Tish? Подтянуть мои визиты»: карточку заводил врач по номеру, а Telegram-аккаунт у человека
 * потом сменился (удалил и завёл заново) — визитов в приложении нет. Сервер привязывает карточки по номеру, который
 * Telegram подтвердил (одна карточка с этим номером и похожее имя). Номера ещё нет — «Поделиться номером» здесь же
 * (useSharePhone: в Telegram, а если он страницу не слышит или это браузер — через бота), и поиск продолжается сам.
 */
export function FindMyVisits({ t }: { t: T }) {
  const client = useQueryClient()
  const [result, setResult] = useState<Result | null>(null)
  const [note, setNote] = useState('')
  const link = useMutation({
    mutationFn: () => unwrap(api.POST('/api/patient/link-by-phone')),
    onMutate: () => { setResult(null); setNote('') },
    onSuccess: async (r) => {
      setResult(!r.phoneKnown ? 'needPhone' : r.linked > 0 ? 'found' : 'none')
      if (!r.phoneKnown || r.linked === 0) return
      haptic('success')
      await Promise.all(['me', 'patient-smile', 'patient-plans', 'patient-bonuses', 'patient-braces'].map((key) => client.invalidateQueries({ queryKey: [key] })))
    },
    onError: () => {
      haptic('error')
      // Сеть или сервер, а не «нет номера»: иначе человек зря снова делится контактом
      setResult('failed')
    },
  })
  // Отказались делиться — подсказка «нужен ваш номер» и так на экране, про запись здесь речи нет
  const { sharing, sharePhone } = useSharePhone(t, () => link.mutate(), (message) => setNote(message === t('needPhone') ? '' : message))
  return (
    <div className="find-visits">
      <p className="hint">{t('findVisitsHint')}</p>
      {result === 'needPhone'
        ? <button type="button" className="btn primary" disabled={sharing} onClick={sharePhone}>{sharing ? t('gettingPhone') : t('sharePhone')}</button>
        : <button type="button" className="btn" disabled={link.isPending} onClick={() => link.mutate()}>{t('findVisits')}</button>}
      {(note || result) && <p role="status" className="hint">{note || t(`findVisits_${result!}`)}</p>}
    </div>
  )
}
