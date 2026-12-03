import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { clinicRequest } from '../settings/clinicUpdate'
import { Select } from '../layout/Select'
import './stock.css'

type Buyers = NonNullable<Schemas['StockSettingsView']['buyers']>

const BUYERS: [Buyers, string][] = [
  ['ADMIN_RECEPTION', 'Руководитель и регистратура'], ['ADMIN', 'Руководитель'], ['RECEPTION', 'Регистратура'], ['ALL', 'Все сотрудники'],
]

/**
 * «⚙ Настройки склада» (руководителю): один склад или свой у каждого врача (раньше — кнопками в шапке склада), списывать
 * ли по норме само при «Приём состоялся» и кто ведёт закупки — им «⚠️ Заканчивается» и утреннее «Пора заказать» общего
 * склада. Свой склад врача — всегда ему самому. Сохраняется сразу, права проверяет сервер.
 */
export function StockSettings() {
  const client = useQueryClient()
  const clinic = useQuery({ queryKey: ['clinic'], queryFn: () => unwrap(api.GET('/api/clinic')) })
  const settings = useQuery({ queryKey: ['stock-settings'], queryFn: () => unwrap(api.GET('/api/supplies/settings')) })
  const separate = useMutation<Schemas['ClinicView'], ApiError, boolean>({
    mutationFn: (on) => unwrap(api.PUT('/api/clinic', { body: clinicRequest(clinic.data!, { separateSupplies: on }) })),
    onSuccess: (saved) => {
      client.setQueryData(['clinic'], saved)
      void client.invalidateQueries({ queryKey: ['me'] })
      void client.invalidateQueries({ queryKey: ['supplies'] })
    },
  })
  const save = useMutation<Schemas['StockSettingsView'], ApiError, Schemas['StockSettingsControllerUpdate']>({
    mutationFn: (body) => unwrap(api.PUT('/api/supplies/settings', { body })),
    onSuccess: (saved) => client.setQueryData(['stock-settings'], saved),
  })
  const s = settings.data
  return (
    <section className="card-block stock-settings" aria-label="Настройки склада">
      <h3>Настройки склада</h3>
      {clinic.data && (
        <div className="stock-setting">
          <span className="stock-setting-label">Склад</span>
          {/* Две кнопки вместо галочки (2026-11-21): видно, какой склад сейчас и какой второй вариант */}
          <div className="segments stock-mode" role="radiogroup" aria-label="Склад">
            {([[false, 'Один склад на всех'], [true, 'Свой у каждого врача']] as const).map(([on, label]) => (
              <button key={label} type="button" role="radio" aria-checked={Boolean(clinic.data!.separateSupplies) === on}
                aria-pressed={Boolean(clinic.data!.separateSupplies) === on} disabled={separate.isPending}
                title={on ? 'Врач видит и тратит свои материалы и общие.' : 'Материалы общие.'}
                onClick={() => Boolean(clinic.data!.separateSupplies) !== on && separate.mutate(on)}>{label}</button>
            ))}
          </div>
        </div>
      )}
      {s && (
        <>
          <label className="check stock-setting">
            <input type="checkbox" checked={s.autoSpend} disabled={save.isPending}
              onChange={(e) => save.mutate({ autoSpend: e.target.checked })} />
            <span>Списывать материалы по норме автоматически при «Приём состоялся»
              <span className="hint small"> — по нормам услуг (Клиника → Услуги и цены); не хватает — спишется, сколько есть. В карточке приёма можно отменить.</span></span>
          </label>
          <label className="stock-setting">
            <span className="stock-setting-label">Кто ведёт закупки</span>
            <Select aria-label="Кто ведёт закупки" value={s.buyers ?? 'ADMIN_RECEPTION'} disabled={save.isPending}
              onChange={(e) => save.mutate({ buyers: e.target.value })}>
              {BUYERS.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
            </Select>
            <span className="hint small">Им — «⚠️ Заканчивается» и утреннее «Пора заказать» по общему складу. Свой склад врача — ему самому.</span>
          </label>
        </>
      )}
      {(separate.error ?? save.error ?? settings.error) && (
        <p className="error" role="alert">{(separate.error ?? save.error ?? settings.error)!.message}</p>
      )}
    </section>
  )
}
