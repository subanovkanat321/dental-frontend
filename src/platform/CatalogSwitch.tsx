import { plural } from '../lib/plural'
import { useCatalogState, useCatalogTurn } from './useCatalog'
import '../switch.css'

/**
 * «Показывать все места на tish.kg/clinics» (владелец, 2026-12-30): клиники списка — в каталоге после клиник Tish, магазины,
 * лаборатории и склады из «Справочника» — на своих вкладках. Включает владелец сам; рядом — сколько видно и почему не все.
 */
export function CatalogSwitch() {
  const { data } = useCatalogState()
  const turn = useCatalogTurn()
  if (!data) return null
  const clinics = `${data.shown} ${plural(data.shown, 'клиника', 'клиники', 'клиник')}`
  // Записи считаем за 30 дней: старше сервер не хранит
  const without = [
    data.noAddress > 0 && `без адреса — ${data.noAddress}`,
    data.inTish > 0 && `уже в Tish — ${data.inTish}`,
    data.hidden > 0 && `убрали вы — ${data.hidden}`,
  ].filter(Boolean)
  return (
    <div className="outreach-catalog">
      <label className="toggle-row">
        <span className="toggle-row-text">
          <strong>Показывать все места на tish.kg/clinics</strong>
          <span className="hint">{data.on ? `Видно: ${clinics}, после клиник Tish.` : `Появится ${clinics}, после клиник Tish: название, адрес, телефон.`} Магазины, лаборатории и склады — из «Настройки → Справочник», на своих вкладках.
            {data.requests > 0 && ` Записались: ${data.requests}, клиники подтвердили — ${data.confirmed}.`}
            {without.length > 0 && ` Не показываем: ${without.join(', ')}.`} Попросили убрать — «⋯» у клиники.</span>
        </span>
        <input type="checkbox" role="switch" className="switch" aria-label="Показывать все места на tish.kg/clinics" checked={data.on} disabled={turn.isPending}
          onChange={(e) => turn.mutate(e.target.checked)} />
      </label>
      {turn.error && <p className="error" role="alert">{turn.error.message}</p>}
    </div>
  )
}
