import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { api, unwrap, type ApiError, type Schemas } from '../../api/client'
import { haptic } from '../../lib/telegram'
import type { T } from '../i18n'

type View = Schemas['BrushReminderView']

const HOURS = [19, 20, 21, 22]

/**
 * Вечернее напоминание ботом «🪥 пора почистить зубы» (V303): по умолчанию выключено, включает только сам пациент, час —
 * 19–22 по Бишкеку. Не загрузилось (нет сети) — блока нет: таймер работает и без него.
 */
export function BrushReminder({ t, errorText }: { t: T; errorText: (e: unknown) => string }) {
  const client = useQueryClient()
  const view = useQuery({ queryKey: ['patient-brush-reminder'], queryFn: () => unwrap(api.GET('/api/patient/brush-reminder')) })
  const save = useMutation<View, ApiError, { enabled: boolean; hour: number }>({
    mutationFn: (body) => unwrap(api.PUT('/api/patient/brush-reminder', { body })),
    onSuccess: (fresh) => {
      haptic('success')
      client.setQueryData(['patient-brush-reminder'], fresh)
    },
    onError: () => haptic('error'),
  })
  const v = view.data
  if (!v) return null
  return (
    <div className="deposit-card brush-remind">
      <label className="consent">
        <input type="checkbox" checked={v.enabled} disabled={save.isPending} onChange={(e) => save.mutate({ enabled: e.target.checked, hour: v.hour })} />
        {' '}<span><strong>{t('brushRemind')}</strong><br /><span className="hint">{t('brushRemindHint')}</span></span>
      </label>
      {v.enabled && (
        <div className="source-chips" role="group" aria-label={t('brushRemindAt')}>
          {HOURS.map((h) => (
            <button key={h} type="button" className="source-chip" aria-pressed={v.hour === h} disabled={save.isPending}
              onClick={() => save.mutate({ enabled: true, hour: h })}>{h}:00</button>
          ))}
        </div>
      )}
      <span className={v.enabled ? 'status tone-ok' : 'hint'} role="status">{v.enabled ? t('brushRemindOn', { h: v.hour }) : t('brushRemindOff')}</span>
      {save.error && <p className="error" role="alert">{errorText(save.error)}</p>}
    </div>
  )
}
