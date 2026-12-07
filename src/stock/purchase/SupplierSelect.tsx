import { Select } from '../../layout/Select'
import type { Supplier } from './api'

/** Пункт «＋ Новый поставщик» в списке — не поставщик, а действие. */
const NEW = 'new'

/**
 * Выбор поставщика — один на «Заказ»: строка позиции «Где берём?», заголовок группы «Поставщик не выбран» и окно
 * «＋ В заказ». Телефон — лист снизу (layout/Select) с поиском сверху всегда, даже при двух поставщиках; лист стоит
 * в видимой части экрана и с клавиатурой не прячется (tokens.css, .ui-select-backdrop). Последний пункт —
 * «＋ Новый поставщик» (onNew).
 */
export function SupplierSelect({ label, suppliers, value, placeholder = 'Где берём?', onPick, onNew, disabled }: {
  label: string
  suppliers: Supplier[]
  value: number | null
  placeholder?: string
  onPick: (supplierId: number) => void
  onNew?: () => void
  disabled?: boolean
}) {
  return (
    <Select aria-label={label} value={value == null ? '' : String(value)} searchFrom={0} disabled={disabled} onChange={(e) => {
      if (e.target.value === NEW) onNew?.()
      else if (e.target.value) onPick(Number(e.target.value))
    }}>
      {value == null && <option value="" disabled>{placeholder}</option>}
      {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
      {onNew && <option value={NEW}>＋ Новый поставщик</option>}
    </Select>
  )
}
