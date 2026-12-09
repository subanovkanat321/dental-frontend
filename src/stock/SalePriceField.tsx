import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'

import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { somText } from '../lib/time'
import { EditButton } from '../layout/EditButton'
import { useStockRefresh } from './supplyMove'

type Supply = Schemas['SupplyView']

/**
 * «Продаётся пациентам» (V380, шаг 9Б): цена продажи за единицу — тогда товар есть в «＋ Товар» в оплате приёма, а продажа
 * списывает его со склада («продажа»). Пусто — не продаётся. Ассистенту не показываем (деньги склада).
 */
export function SalePriceField({ supply: s }: { supply: Supply }) {
  const refresh = useStockRefresh()
  const [editing, setEditing] = useState(false)
  const [value, setValue] = useState(s.salePriceSom ? String(s.salePriceSom) : '')
  const save = useMutation<Supply, ApiError, number | undefined>({
    mutationFn: (salePriceSom) => unwrap(api.PUT('/api/supplies/{id}/sale-price', { params: { path: { id: s.id } }, body: { salePriceSom } })),
    onSuccess: () => {
      setEditing(false)
      refresh()
    },
  })
  const open = () => { setValue(s.salePriceSom ? String(s.salePriceSom) : ''); setEditing(true) }
  if (!editing) {
    // Не продаётся — словами, а не одним карандашом: так руководитель находит, где включить продажу щётки
    return s.salePriceSom ? (
      <p className="supply-expiry-line" aria-label="Продажа пациентам">
        <span>🛍 Продаётся пациентам: {somText(s.salePriceSom)} за {s.unit}</span>
        <EditButton label="Изменить цену продажи" onClick={open} />
      </p>
    ) : (
      <p className="supply-expiry-line" aria-label="Продажа пациентам">
        <button type="button" className="link" onClick={open}>🛍 Продавать пациентам</button>
        <span className="hint small">щётки, пасты — в оплате приёма</span>
      </p>
    )
  }
  return (
    <form className="form" aria-label="Цена продажи" onSubmit={(e) => { e.preventDefault(); save.mutate(value ? Number(value) : undefined) }}>
      <label className="field"><span>Цена продажи пациенту, сом за {s.unit}</span>
        <input inputMode="numeric" value={value} placeholder="например, 500" autoFocus
          onChange={(e) => setValue(e.target.value.replace(/\D/g, ''))} />
        <span className="hint small">Щётка, ирригатор, паста — продаются в оплате приёма кнопкой «＋ Товар». В выручку и процент врача не входят.</span>
      </label>
      {save.error && <p className="error" role="alert">{save.error.fieldErrors.salePriceSom ?? save.error.message}</p>}
      <div className="row">
        <button type="submit" className="btn primary" disabled={save.isPending}>Сохранить</button>
        {!!s.salePriceSom && <button type="button" className="btn" disabled={save.isPending} onClick={() => save.mutate(undefined)}>Не продавать</button>}
        <button type="button" className="link" onClick={() => setEditing(false)}>Отмена</button>
      </div>
    </form>
  )
}
