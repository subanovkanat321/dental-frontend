import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'

import { api, ApiError, unwrap, upload, type Schemas } from '../api/client'
import { DateInput } from '../layout/DateInput'
import { Select } from '../layout/Select'
import { AI_MAX_FILES, aiFilesError, aiFilesForm } from '../lib/aiFiles'
import { somText, todayIn } from '../lib/time'
import { useClose } from '../lib/useClose'
import { kindOf } from './kind'
import { useRefreshPurchases, useSuppliers } from './purchase/api'
import { useStockRefresh } from './supplyMove'

type Me = Schemas['BookingViewsMe']
type Supply = Schemas['SupplyView']
type Draft = Schemas['InvoicePhotosDraft']
type Received = Schemas['InvoicePhotosReceived']

const NEW = 'new'
const NEW_GOODS = 'new-goods'

/** Позиция черновика в правке: target — id материала склада или «новый материал / товар»; поля — строки ввода. */
type Line = {
  key: number
  on: boolean
  target: string
  name: string
  unit: string
  qty: string
  sum: string
  row: Schemas['InvoicePhotosRow']
}

function lines(draft: Draft): Line[] {
  return (draft.rows ?? []).map((r, i) => ({
    key: i,
    // Количество не разобрали (дробное, пусто) — пусть человек впишет и отметит сам
    on: r.quantity != null,
    target: r.match ? String(r.match.id) : NEW,
    name: r.name ?? '',
    unit: r.unit ?? 'шт',
    qty: r.quantity == null ? '' : String(r.quantity),
    sum: r.sumSom == null ? '' : String(r.sumSom),
    row: r,
  }))
}

const isNew = (l: Line) => l.target === NEW || l.target === NEW_GOODS

/** Что не так с отмеченной строкой: пусто — можно оформлять. */
function problem(l: Line): string {
  if (!/^\d+$/.test(l.qty.trim()) || Number(l.qty) < 1) return 'Количество — целое число от 1'
  if (l.sum.trim() && !/^\d+$/.test(l.sum.trim())) return 'Сумма — целое число сомов'
  if (isNew(l) && !l.name.trim()) return 'Укажите название'
  if (isNew(l) && !l.unit.trim()) return 'Укажите единицу'
  return ''
}

/**
 * «📷 Приход по накладной» на складе: фото или PDF накладной → ИИ на сервере выписывает поставщика, дату и позиции →
 * черновик здесь: у каждой позиции — материал склада (сервер сопоставил: «на складе» или «похоже на») или новый, количество
 * и сумма. Ничего не сохраняется до «Оформить приход»; потом это обычные поставки, как «＋ Пришла поставка».
 *
 * @param doctorId склад, выбранный в фильтре «Чей склад» (руководитель и регистратура при «своём складе у каждого врача»)
 */
export function InvoicePanel({ me, supplies, doctorId, onClose }: {
  me: Me
  supplies: Supply[]
  doctorId: number | null
  onClose: () => void
}) {
  useClose(onClose)
  const refresh = useStockRefresh()
  const refreshPurchases = useRefreshPurchases()
  const suppliers = useSuppliers()
  const separate = Boolean(me.clinic?.separateSupplies)
  const choosesDoctor = separate && Boolean(me.admin || me.reception || me.doctorId == null)
  const doctors = (me.doctors ?? []).filter((d) => d.active !== false)
  const [owner, setOwner] = useState(choosesDoctor && doctorId != null ? String(doctorId) : '')
  const ownerId = choosesDoctor && owner ? Number(owner) : undefined
  const [pickError, setPickError] = useState('')
  const [rows, setRows] = useState<Line[] | null>(null)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [deliveredOn, setDeliveredOn] = useState(todayIn())
  const [supplier, setSupplier] = useState('')

  const read = useMutation<Draft, ApiError, File[]>({
    mutationFn: async (files) => upload<Draft>(`/api/supplies/invoice${ownerId != null ? `?doctorId=${ownerId}` : ''}`,
      await aiFilesForm(files, 'invoice.jpg')),
    onSuccess: (d) => {
      setDraft(d)
      setRows(lines(d))
      setDeliveredOn(d.deliveredOn ?? todayIn())
      setSupplier(d.supplier ? String(d.supplier.id) : d.supplierName ? NEW : '')
    },
  })
  const save = useMutation<Received, ApiError, Line[]>({
    mutationFn: (chosen) => unwrap(api.POST('/api/supplies/invoice/save', {
      body: {
        doctorId: ownerId,
        deliveredOn: deliveredOn !== todayIn() ? deliveredOn : undefined,
        supplierId: supplier && supplier !== NEW ? Number(supplier) : undefined,
        supplierName: supplier === NEW ? draft?.supplierName : undefined,
        items: chosen.map((l) => ({
          supplyId: isNew(l) ? undefined : Number(l.target),
          name: isNew(l) ? l.name.trim() : undefined,
          unit: isNew(l) ? l.unit.trim() : undefined,
          kind: isNew(l) ? (l.target === NEW_GOODS ? 'GOODS' as const : 'MATERIAL' as const) : undefined,
          quantity: Number(l.qty),
          costSom: l.sum.trim() ? Number(l.sum) : undefined,
        })),
      },
    })),
    onSuccess: () => {
      refresh()
      refreshPurchases()
    },
  })

  const pick = (list: FileList | null) => {
    setPickError('')
    const files = Array.from(list ?? [])
    if (!files.length) return
    const error = aiFilesError(files)
    if (error) return setPickError(error)
    read.mutate(files)
  }
  const change = (key: number, patch: Partial<Line>) => setRows((prev) => prev?.map((l) => (l.key === key ? { ...l, ...patch } : l)) ?? null)
  // Материалы склада, куда принимаем: свой склад врача и общий (как сопоставлял сервер)
  const stock = supplies
    .filter((s) => !separate || s.doctorId == null || (ownerId != null ? s.doctorId === ownerId : !choosesDoctor && s.doctorId === me.doctorId))
    .sort((a, b) => (a.name ?? '').localeCompare(b.name ?? '', 'ru'))
  const byId = new Map(supplies.map((s) => [String(s.id), s]))
  const materials = stock.filter((s) => kindOf(s) === 'MATERIAL')
  const goods = stock.filter((s) => kindOf(s) === 'GOODS')
  const chosen = (rows ?? []).filter((l) => l.on)
  const bad = chosen.some((l) => problem(l))
  const chosenSum = chosen.reduce((sum, l) => sum + (/^\d+$/.test(l.sum.trim()) ? Number(l.sum) : 0), 0)
  const done = save.data
  const list = suppliers.data ?? []

  return (
    <aside className="panel wide" aria-label="Приход по накладной">
      <header className="panel-head">
        <div>
          <h2>Приход по накладной</h2>
          <span className="hint">ИИ выпишет позиции накладной — вы проверите и оформите приход. Ничего не меняется без «Оформить приход».</span>
        </div>
        <button type="button" className="btn ghost" aria-label="Закрыть" onClick={onClose}>✕</button>
      </header>

      {done ? (
        <section role="status">
          <p className="tone-ok">{`Приход оформлен: позиций — ${done.lines}`}{done.created > 0 ? `, новых на складе — ${done.created}` : ''}
            {done.costSom > 0 ? `, на сумму ${somText(done.costSom)}` : ''}.</p>
          <p className="hint small">Суммы — в «Расходах на склад», поставщик и цена — в истории цен материала. Новым материалам поставьте минимум в карточке.</p>
          <button type="button" className="btn" onClick={onClose}>Закрыть</button>
        </section>
      ) : rows == null ? (
        <section className="price-photo-pick">
          {choosesDoctor && doctors.length > 0 && (
            <label className="field"><span>Чей склад</span>
              <Select value={owner} disabled={read.isPending} onChange={(e) => setOwner(e.target.value)}>
                <option value="">Общий</option>
                {doctors.map((d) => <option key={d.id} value={d.id}>{d.fullName}</option>)}
              </Select>
            </label>
          )}
          <label className="btn primary price-photo-file">
            {read.isPending ? 'ИИ читает накладную…' : '📷 Выбрать фото или PDF'}
            <input type="file" accept="image/*,application/pdf" multiple className="sr-only" disabled={read.isPending}
              aria-label="Фото или PDF накладной" onChange={(e) => { pick(e.target.files); e.target.value = '' }} />
          </label>
          <p className="hint small">До {AI_MAX_FILES} файлов, всего до 10 страниц. Снимайте ровно, при хорошем свете, чтобы цифры читались.
            {read.isPending && ' Обычно до минуты.'}</p>
          {(pickError || read.error) && <p className="error" role="alert">{pickError || read.error?.message}</p>}
        </section>
      ) : (
        <>
          <p className="hint small">{`Позиций: ${rows.length}. Отмечено: ${chosen.length}.`} Сверьте количество и суммы с накладной — ИИ может ошибиться.
            {draft?.cut && ' Показаны первые 200 позиций — остальное загрузите отдельно.'}</p>
          <ul className="price-photo-rows" aria-label="Позиции накладной">
            {rows.map((l) => {
              const p = l.on ? problem(l) : ''
              const target = isNew(l) ? null : byId.get(l.target) ?? null
              const similar = l.row.match && !l.row.match.exact && l.target === String(l.row.match.id)
              const otherUnit = target && l.row.unit && target.unit && l.row.unit.toLowerCase() !== target.unit.toLowerCase()
              const qty = Number(l.qty)
              const price = l.sum.trim() && qty >= 1 ? Math.round(Number(l.sum) / qty) : null
              return (
                <li key={l.key} className={l.on ? 'price-photo-row is-on' : 'price-photo-row'}>
                  <label className="price-photo-check">
                    <input type="checkbox" checked={l.on} onChange={(e) => change(l.key, { on: e.target.checked })}
                      aria-label={`Принять: ${l.row.name}`} />
                    <span className="small">Принять</span>
                  </label>
                  <span className="price-photo-name">
                    <b>{l.row.name}</b>
                    <span className="hint small">{` · в накладной: ${l.row.quantity ?? '?'} ${l.row.unit ?? ''}`}
                      {l.row.priceSom != null ? ` × ${somText(l.row.priceSom)}` : ''}{l.row.sumSom != null ? ` = ${somText(l.row.sumSom)}` : ''}</span>
                  </span>
                  <span className="price-photo-fields">
                    <Select aria-label={`Куда: ${l.row.name}`} value={l.target} onChange={(e) => change(l.key, { target: e.target.value })}>
                      <option value={NEW}>＋ Новый материал</option>
                      <option value={NEW_GOODS}>＋ Новый товар</option>
                      {materials.length > 0 && (
                        <optgroup label="Материалы">
                          {materials.map((s) => <option key={s.id} value={s.id}>{`${s.name} · ${s.quantity} ${s.unit}`}</option>)}
                        </optgroup>
                      )}
                      {goods.length > 0 && (
                        <optgroup label="Товары">
                          {goods.map((s) => <option key={s.id} value={s.id}>{`${s.name} · ${s.quantity} ${s.unit}`}</option>)}
                        </optgroup>
                      )}
                    </Select>
                    {isNew(l) && (
                      <>
                        <input className="price-photo-name" aria-label={`Название: ${l.row.name}`} value={l.name} maxLength={100}
                          onChange={(e) => change(l.key, { name: e.target.value })} />
                        <label className="catalog-price">
                          <span className="hint">Ед.</span>
                          <input className="invoice-unit" aria-label={`Единица: ${l.row.name}`} value={l.unit} maxLength={10}
                            onChange={(e) => change(l.key, { unit: e.target.value })} />
                        </label>
                      </>
                    )}
                    <label className="catalog-price">
                      <span className="hint">Сколько</span>
                      <input type="number" min={1} step={1} inputMode="numeric" aria-label={`Количество: ${l.row.name}`} value={l.qty}
                        onChange={(e) => change(l.key, { qty: e.target.value })} />
                      <span className="hint">{isNew(l) ? l.unit : target?.unit}</span>
                    </label>
                    <label className="catalog-price">
                      <span className="hint">Сумма</span>
                      <input type="number" min={0} inputMode="numeric" aria-label={`Сумма: ${l.row.name}`} value={l.sum}
                        onChange={(e) => change(l.key, { sum: e.target.value })} />
                      <span className="hint">{price != null ? `сом · ${somText(price)} за ед.` : 'сом'}</span>
                    </label>
                  </span>
                  {similar && <span className="hint small invoice-note">{`Похоже на «${l.row.match?.name}» — проверьте, что это тот же материал, или выберите другой`}</span>}
                  {!similar && target && l.on && <span className="hint small invoice-note">{`На складе: «${target.name}», сейчас ${target.quantity} ${target.unit}`}</span>}
                  {otherUnit && <span className="tone-wait small invoice-note">{`В накладной — ${l.row.unit}, на складе — ${target.unit}: впишите количество в «${target.unit}»`}</span>}
                  {p && <span className="error small">{p}</span>}
                </li>
              )
            })}
          </ul>
          <div className="invoice-footer">
            <label className="field"><span>Дата поставки</span>
              <DateInput value={deliveredOn} max={todayIn()} onChange={(e) => e.target.value && setDeliveredOn(e.target.value)} />
            </label>
            <label className="field"><span>Поставщик</span>
              <Select aria-label="Поставщик" value={supplier} onChange={(e) => setSupplier(e.target.value)}>
                <option value="">Не указывать</option>
                {draft?.supplierName && !draft.supplier && <option value={NEW}>{`＋ ${draft.supplierName} (добавить в поставщики)`}</option>}
                {list.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </Select>
            </label>
            <p className="hint small">{`Сумма отмеченных: ${somText(chosenSum)}`}
              {draft?.totalSom != null ? ` · итог накладной: ${somText(draft.totalSom)}` : ''}
              {draft?.totalSom != null && draft.totalSom !== chosenSum ? ' — не совпадает, проверьте строки' : ''}</p>
          </div>
          {save.error && <p className="error" role="alert">{Object.values(save.error.fieldErrors)[0] ?? save.error.message}</p>}
          <div className="actions">
            <button type="button" className="btn primary" disabled={!chosen.length || bad || save.isPending}
              onClick={() => save.mutate(chosen)}>{save.isPending ? 'Оформляем…' : `Оформить приход (${chosen.length})`}</button>
            <button type="button" className="btn" disabled={save.isPending} onClick={() => { setRows(null); setDraft(null); read.reset() }}>Другие файлы</button>
          </div>
        </>
      )}
    </aside>
  )
}
