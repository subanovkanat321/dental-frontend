import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import { api, unwrap } from '../../api/client'
import { haptic, telegram } from '../../lib/telegram'
import type { T } from '../i18n'

type Result = 'found' | 'none' | 'needPhone' | 'oldTelegram' | 'failed'

/**
 * «Уже лечились в Tish? Подтянуть мои визиты»: карточку заводил врач по номеру, а Telegram-аккаунт у человека
 * потом сменился (удалил и завёл заново) — визитов в приложении нет. Сервер привязывает карточки по номеру, который
 * Telegram подтвердил (одна карточка с этим номером и похожее имя). Номера ещё нет — просим поделиться им (requestContact).
 */
export function FindMyVisits({ t }: { t: T }) {
  const client = useQueryClient()
  const [result, setResult] = useState<Result | null>(null)
  const link = useMutation<Result, unknown, void>({
    mutationFn: async () => {
      let r = await unwrap(api.POST('/api/patient/link-by-phone'))
      if (!r.phoneKnown) {
        const app = telegram()
        if (!app?.requestContact || (app.isVersionAtLeast && !app.isVersionAtLeast('6.9'))) return app ? 'oldTelegram' : 'needPhone'
        const shared = await new Promise<boolean>((resolve) => app.requestContact!(resolve))
        if (!shared) return 'needPhone'
        // Контакт уходит боту отдельно от нас — даём ему секунду-другую
        for (let i = 0; i < 5 && !r.phoneKnown; i++) {
          await new Promise((resolve) => setTimeout(resolve, 800))
          r = await unwrap(api.POST('/api/patient/link-by-phone'))
        }
        if (!r.phoneKnown) return 'needPhone'
      }
      return r.linked > 0 ? 'found' : 'none'
    },
    onSuccess: async (r) => {
      setResult(r)
      if (r === 'found') {
        haptic('success')
        await Promise.all(['me', 'patient-smile', 'patient-plans', 'patient-bonuses', 'patient-braces'].map((key) => client.invalidateQueries({ queryKey: [key] })))
      }
    },
    onError: () => {
      haptic('error')
      // Сеть или сервер, а не «нет номера»: иначе человек зря снова делится контактом
      setResult('failed')
    },
  })
  return (
    <div className="find-visits">
      <p className="hint">{t('findVisitsHint')}</p>
      <button type="button" className="btn" disabled={link.isPending} onClick={() => { setResult(null); link.mutate() }}>{t('findVisits')}</button>
      {result && <p role="status" className="hint">{t(`findVisits_${result}`)}</p>}
    </div>
  )
}
