import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { Loading } from '../layout/Loading'
import { SubHeader } from './SubHeader'

type Settings = Schemas['OpinionsSettings']

const KEY = ['opinion-settings']

/**
 * «Настройки → Привлечение пациентов → Второе мнение» (бэклог 2026-11-30, п. 8, бэкенд `/api/clinic/opinion-settings`):
 * принимать ли запросы пациентов Tish своего города «второе мнение и цена». По умолчанию — да; меняет руководитель
 * (сервер: 403 остальным); сохраняется сразу.
 */
export function OpinionSettingsPage({ onBack }: { onBack: () => void }) {
  const client = useQueryClient()
  const current = useQuery<Settings, ApiError>({ queryKey: KEY, queryFn: () => unwrap(api.GET('/api/clinic/opinion-settings')) })
  const save = useMutation<Settings, ApiError, boolean>({
    mutationFn: (accepts) => unwrap(api.PUT('/api/clinic/opinion-settings', { body: { accepts } })),
    onSuccess: (now) => {
      client.setQueryData(KEY, now)
      void client.invalidateQueries({ queryKey: ['clinic-opinions'] })
    },
  })
  const accepts = save.isPending ? save.variables : current.data?.accepts
  return (
    <section className="schedule-main">
      <SubHeader title="Второе мнение" onBack={onBack} />
      {current.isPending ? <Loading />
        : current.error ? <p className="error">{current.error.message}</p>
          : (
            <section className="card-block form" aria-label="Запросы на второе мнение">
              <p className="hint">
                Пациенты в Mini App Tish описывают, что им нужно (имплант, коронка, брекеты…), и прикладывают фото плана или снимка —
                клиники их города отвечают ценой и сроком. Запросы — в «Пациенты → Вопросы → Второе мнение», без имени и телефона пациента, пока он
                не выбрал клинику.
              </p>
              <label className="check">
                <input type="checkbox" checked={accepts ?? true} disabled={save.isPending} onChange={(e) => save.mutate(e.target.checked)} />
                <span><strong>Принимать запросы на второе мнение</strong><span className="hint"> — только если клиника показана в каталоге
                  Tish и в «О клинике» указан город. Новые запросы приходят руководителю и регистратуре в бот.</span></span>
              </label>
              {save.error && <p className="error" role="alert">{save.error.message}</p>}
            </section>
          )}
    </section>
  )
}
