import { useMutation, useQuery } from '@tanstack/react-query'
import { ask } from '../lib/confirm'
import { useState, type FormEvent } from 'react'

import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { useClose } from '../lib/useClose'
import { shortDate, somText } from '../lib/time'
import { isAssistant } from '../lib/roles'
import { Select } from '../layout/Select'
import { EmptyState } from '../layout/EmptyState'
import { Loading } from '../layout/Loading'
import { Fold } from '../layout/Fold'
import { MoveFields } from './MoveFields'
import { useStockRefresh as useRefresh, useSupplyMove } from './supplyMove'
import { OrderFold } from './purchase/OrderFold'
import { DateInput } from '../layout/DateInput'
import { EditButton } from '../layout/EditButton'
import { expiryDate, expiryOf } from './expiry'
import { SalePriceField } from './SalePriceField'
import { kindOf, type SupplyKind } from './kind'

type Me = Schemas['BookingViewsMe']
type Supply = Schemas['SupplyView']

const REASONS: Record<string, string> = { USE: 'списали', DELIVERY: 'поставка', CORRECTION: 'пересчёт', START: 'начальный остаток', SALE: 'продажа' }

/** Цена за единицу в истории: «по 250 сом/шт». */
function unitPrice(costSom: number, delta: number, unit?: string): string {
  return delta > 0 ? ` (по ${somText(Math.round(costSom / delta))}/${unit ?? 'шт'})` : ''
}

/**
 * Карточка материала справа: списать или принять поставку (с ценой — она пойдёт в расходы),
 * поменять название, единицу и минимум, чей склад, история движений. Удалить — руководитель любой, врач — свой
 * материал своего склада (общий клиники — только руководитель, 2026-11-21).
 */
export function SupplyPanel({ supply: s, me, onClose, onMoved }: {
  supply: Supply
  me: Me
  onClose: () => void
  /** Материал перенесли в другой склад — список может его больше не показывать при фильтре по врачу. */
  onMoved?: (s: Supply) => void
}) {
  useClose(onClose)
  const refresh = useRefresh()
  // Сколько, сумма и дата поставки — общая логика с «＋ Поставка» в «Расходах на склад»
  const m = useSupplyMove()
  const [settings, setSettings] = useState({ name: s.name ?? '', unit: s.unit ?? '', minQuantity: String(s.minQuantity) })
  const [saved, setSaved] = useState('')
  // На складе 0 — списывать нечего (сервер ответит 409): сразу поставка
  const empty = s.quantity <= 0
  // Товар уходит продажей в оплате приёма — в его карточке по умолчанию поставка; «Списать» — для брака и потерь
  const [mode, setMode] = useState<'use' | 'delivery'>(empty || kindOf(s) === 'GOODS' ? 'delivery' : 'use')
  const writeOff = mode === 'use' && !empty
  const pickMode = (next: 'use' | 'delivery') => {
    setMode(next)
    m.setDone('')
    m.move.reset()
  }

  const history = useQuery({
    queryKey: ['supply-history', s.id],
    queryFn: () => unwrap(api.GET('/api/supplies/{id}/history', { params: { path: { id: s.id } } })),
  })
  const save = useMutation<Supply, ApiError>({
    mutationFn: () => unwrap(api.PUT('/api/supplies/{id}', {
      params: { path: { id: s.id } },
      body: { name: settings.name.trim(), unit: settings.unit.trim(), minQuantity: Number(settings.minQuantity) },
    })),
    onSuccess: () => {
      setSaved('Сохранено')
      refresh()
    },
  })
  const goods = kindOf(s) === 'GOODS'
  // «Материал / Товар» — одним нажатием, сразу на сервер (тот же PUT, что «Настройки»: название и минимум — как есть)
  const switchKind = useMutation<Supply, ApiError, SupplyKind>({
    mutationFn: (kind) => unwrap(api.PUT('/api/supplies/{id}', {
      params: { path: { id: s.id } },
      body: { name: s.name ?? '', unit: s.unit ?? 'шт', minQuantity: s.minQuantity, kind },
    })),
    onSuccess: () => refresh(),
  })
  const remove = useMutation<unknown, ApiError>({
    mutationFn: () => unwrap(api.DELETE('/api/supplies/{id}', { params: { path: { id: s.id } } })),
    onSuccess: () => {
      refresh()
      onClose()
    },
  })

  const submitSettings = (e: FormEvent) => {
    e.preventDefault()
    setSaved('')
    save.mutate()
  }

  return (
    <aside className="panel" aria-label={goods ? 'Товар' : 'Материал'}>
      <header className="panel-head">
        <div>
          <h2>{s.name}</h2>
          {s.doctorName && <span className="hint">Склад врача: {s.doctorName}</span>}
        </div>
        <button type="button" className="btn ghost" aria-label="Закрыть" onClick={onClose}>✕</button>
      </header>
      {/* Вид позиции (V396): материал — на приёмы, товар — пациентам в оплате. Перепутали — одно нажатие */}
      <div className="segments supply-kind" role="group" aria-label="Вид">
        <button type="button" aria-pressed={!goods} disabled={switchKind.isPending} onClick={() => goods && switchKind.mutate('MATERIAL')}
          title="Расходник: списывается на приёмах, входит в себестоимость">Материал</button>
        <button type="button" aria-pressed={goods} disabled={switchKind.isPending} onClick={() => !goods && switchKind.mutate('GOODS')}
          title="Продаётся пациентам в оплате приёма («＋ Товар»)">Товар</button>
      </div>
      {switchKind.error && <p className="error" role="alert">{switchKind.error.message}</p>}
      {/* Остаток 0 и не «заканчивается» — из стартового набора, остаток ещё не вносили (сервер: fresh) */}
      {s.quantity === 0 && !s.low
        ? <p className="stock-big hint">Остаток не внесён — внесите приход: «＋ Пришла поставка»</p>
        : <p className={`stock-big ${s.quantity === 0 ? 'tone-bad' : s.low ? 'tone-wait' : 'tone-ok'}`}>
          {s.quantity === 0 ? 'Закончился' : `Осталось: ${s.quantity} ${s.unit}${s.low ? ' — мало' : ''}`}
        </p>}
      {s.orderedAt && (s.dismissed
        ? <p className="hint">Убран из списка заказа {shortDate(s.orderedAt)} — вернётся, когда пополните и он снова закончится</p>
        : <p className="hint">Заказан {shortDate(s.orderedAt)}{s.orderedBy ? ` · ${s.orderedBy}` : ''}</p>)}
      <ExpiryField supply={s} />
      {/* Цена продажи — только у товара: без неё «＋ Товар» его не предложит */}
      {goods && !isAssistant(me) && <SalePriceField supply={s} />}
      {goods && isAssistant(me) && !s.salePriceSom && <p className="hint small">Цену продажи укажут врач, регистратура или руководитель</p>}

      <div className="form">
        {/* Что делаем — списание или поставка: у поставки свои поля (сумма, дата), у списания их нет */}
        <div className="segments" role="group" aria-label="Что сделать">
          <button type="button" aria-pressed={writeOff} disabled={empty} onClick={() => pickMode('use')}>− Списать</button>
          <button type="button" aria-pressed={!writeOff} onClick={() => pickMode('delivery')}>＋ Пришла поставка</button>
        </div>
        {empty && <p className="hint small">На складе 0 — сначала внесите поставку</p>}
        {goods && writeOff && <p className="hint small">Продажу пациенту отмечают в оплате приёма — «＋ Товар». Здесь — брак, потеря, подарок.</p>}
        <MoveFields m={m} me={me} unit={s.unit} writeOff={writeOff} />
        <button type="button" className={`btn${writeOff ? '' : ' primary'}`} disabled={m.move.isPending || !(m.n > 0)}
          onClick={() => m.submit(s, writeOff ? -1 : 1)}>
          {writeOff ? `Списать ${m.n > 0 ? `${m.n} ${s.unit}` : ''}`.trim() : 'Принять поставку'}
        </button>
        {m.error && <p className="error" role="alert">{m.error}</p>}
        {m.done && <p className="tone-ok" role="status">{m.done}</p>}
        {saved && <p className="tone-ok" role="status">{saved}</p>}
      </div>

      {/* Где обычно берём, «в заказ» и цены у поставщиков («Склад → Заказ») */}
      <OrderFold supply={s} me={me} />

      {/* Название, единица, минимум и «Чей склад» нужны редко — свёрнуты, чтобы карточка была короче */}
      <Fold title="Настройки" meta={`мин. ${s.minQuantity} ${s.unit}`}>
        {/* Чей склад: переносят те, кто видит весь склад, — админ и регистратура (сервер: 403 врачу и ассистенту) */}
        {Boolean(me.clinic?.separateSupplies) && !isAssistant(me) && (me.admin || me.reception || me.doctorId == null) && (
          <OwnerField supply={s} me={me} onMoved={onMoved} />
        )}

        <form className="form" aria-label="Настройки материала" onSubmit={submitSettings}>
          <label className="field"><span>Название</span>
            <input value={settings.name} required maxLength={100} onChange={(e) => setSettings({ ...settings, name: e.target.value })} />
          </label>
          <div className="row">
            <label className="field"><span>Единица</span>
              <input value={settings.unit} required maxLength={10} onChange={(e) => setSettings({ ...settings, unit: e.target.value })} />
            </label>
            <label className="field"><span>Минимум</span>
              <input type="number" min={0} value={settings.minQuantity} onChange={(e) => setSettings({ ...settings, minQuantity: e.target.value })} />
            </label>
          </div>
          {save.error && <p className="error" role="alert">{Object.values(save.error.fieldErrors)[0] ?? save.error.message}</p>}
          <button type="submit" className="btn" disabled={save.isPending}>Сохранить</button>
        </form>
      </Fold>

      <section>
        <h3>История</h3>
        {history.data?.length ? (
          <ul className="visits">
            {history.data.map((m, i) => (
              <li key={i}>
                <b className={m.delta < 0 ? 'tone-bad' : 'tone-ok'}>{m.delta > 0 ? '+' : '−'}{Math.abs(m.delta)}</b>
                {' '}{REASONS[m.reason ?? ''] ?? ''}{m.doctorName ? ` · ${m.doctorName}` : ''}
                {m.costSom != null && !isAssistant(me) && <span> · {somText(m.costSom)}<span className="hint">{unitPrice(m.costSom, m.delta, s.unit)}</span></span>}
                {m.expiresOn && <span className="hint"> · годен до {expiryDate(m.expiresOn)}</span>}
                {m.createdAt && <span className="hint"> · {shortDate(m.createdAt, true)}</span>}
              </li>
            ))}
          </ul>
        ) : history.isPending ? <Loading /> : <EmptyState compact title="Движений ещё не было" />}
      </section>

      {(me.admin || (!isAssistant(me) && me.doctorId != null && s.doctorId === me.doctorId)) && (
        <div className="danger-zone">
          <button type="button" className="btn danger" disabled={remove.isPending}
            onClick={() => void ask(`Удалить «${s.name}» со склада? История тоже пропадёт.`).then((ok) => ok && remove.mutate())}>{goods ? 'Удалить товар' : 'Удалить материал'}</button>
          {remove.error && <p className="error">{remove.error.message}</p>}
        </div>
      )}
    </aside>
  )
}

/**
 * «Чей склад» у заведённого материала: общий ↔ врач, сохраняется сразу при выборе. Остаток и история
 * остаются у материала. Материал врача на приёмах других врачей не предлагается — если он в
 * «обычно уходит» у услуг, говорим об этом после переноса.
 */
function OwnerField({ supply: s, me, onMoved }: { supply: Supply; me: Me; onMoved?: (s: Supply) => void }) {
  const refresh = useRefresh()
  const [done, setDone] = useState<{ text: string; services: string[] } | null>(null)
  const current = s.doctorId == null ? '' : String(s.doctorId)
  const doctors = (me.doctors ?? []).filter((d) => d.active !== false || d.id === s.doctorId)
  const change = useMutation<Schemas['SupplyControllerOwnerChanged'], ApiError, string>({
    mutationFn: (to) => unwrap(api.PUT('/api/supplies/{id}/owner', {
      params: { path: { id: s.id } },
      body: { doctorId: to ? Number(to) : undefined },
    })),
    onSuccess: ({ supply, services }) => {
      setDone({
        text: supply?.doctorId == null ? 'Перенесено в общий склад. История осталась.'
          : `Перенесено в склад врача «${supply.doctorName}». История осталась.`,
        services: supply?.doctorId == null ? [] : services ?? [],
      })
      refresh()
      if (supply) onMoved?.(supply)
    },
  })

  return (
    <div className="form" role="group" aria-label="Чей склад">
      <label className="field"><span>Чей склад</span>
        <Select value={change.isPending ? change.variables : current} disabled={change.isPending} onChange={(e) => {
          setDone(null)
          change.reset()
          if (e.target.value !== current) change.mutate(e.target.value)
        }}>
          <option value="">Общий</option>
          {doctors.map((d) => <option key={d.id} value={d.id}>{d.fullName}</option>)}
        </Select>
      </label>
      {!done && !change.error && <p className="hint small">Перенос — сразу; остаток и история остаются у материала. Склад врача видят он и его ассистент.</p>}
      {change.error && <p className="error" role="alert">{change.error.message}</p>}
      {done && <p className="tone-ok" role="status">{done.text}</p>}
      {done && done.services.length > 0 && (
        <p className="hint">«{s.name}» — в «обычно уходит» услуг: {done.services.join(', ')}. На приёмах других врачей его там больше не предложат: им — свой или общий.</p>
      )}
    </div>
  )
}

/** Новая позиция: название, единица, сколько есть, минимум; при «своём складе» — чей. Вид — по вкладке склада. */
export function NewSupplyPanel({ me, doctorId, kind = 'MATERIAL', onClose, onCreated }: {
  me: Me
  doctorId: number | null
  /** Вкладка «Материалы / Товары», из которой нажали «＋ Новый» (V396) */
  kind?: SupplyKind
  onClose: () => void
  onCreated: (s: Supply) => void
}) {
  useClose(onClose)
  const refresh = useRefresh()
  const separate = Boolean(me.clinic?.separateSupplies)
  const choosesDoctor = separate && (me.admin || me.reception || me.doctorId == null)
  const [form, setForm] = useState({ name: '', unit: 'шт', quantity: '', minQuantity: '1', costSom: '', salePriceSom: '', doctorId: doctorId == null ? '' : String(doctorId) })
  // Товар с ценой продажи — сразу в «＋ Товар»: цена уходит вторым запросом (тот же, что в карточке)
  const priced = kind === 'GOODS' && !isAssistant(me) && form.salePriceSom !== ''
  const create = useMutation<Supply, ApiError>({
    mutationFn: async () => {
      const created = await createSupply()
      if (!priced) return created
      // Цену не приняли — товар уже заведён: открываем его карточку, цену поправят там («нет цены»)
      return unwrap(api.PUT('/api/supplies/{id}/sale-price', { params: { path: { id: created.id } }, body: { salePriceSom: Number(form.salePriceSom) } }))
        .catch(() => created)
    },
    onSuccess: (s) => {
      refresh()
      onCreated(s)
    },
  })
  const createSupply = () => unwrap(api.POST('/api/supplies', {
      body: {
        name: form.name.trim(), unit: form.unit.trim(), quantity: Number(form.quantity || 0), minQuantity: Number(form.minQuantity || 0),
        costSom: form.costSom ? Number(form.costSom) : undefined,
        doctorId: choosesDoctor && form.doctorId ? Number(form.doctorId) : undefined,
        kind,
      },
    }))
  const error = (field: string) => create.error?.fieldErrors[field]
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value })

  return (
    <aside className="panel" aria-label={kind === 'GOODS' ? 'Новый товар' : 'Новый материал'}>
      <header className="panel-head">
        <h2>{kind === 'GOODS' ? 'Новый товар' : 'Новый материал'}</h2>
        <button type="button" className="btn ghost" aria-label="Закрыть" onClick={onClose}>✕</button>
      </header>
      <form className="form" onSubmit={(e) => { e.preventDefault(); create.mutate() }}>
        <label className="field"><span>Название</span>
          <input value={form.name} required maxLength={100} autoFocus placeholder={kind === 'GOODS' ? 'Например: Зубная щётка' : 'Например: Анестетик'} onChange={set('name')} />
        </label>
        {error('name') && <p className="error">{error('name')}</p>}
        <div className="row">
          <label className="field"><span>Единица</span>
            <input value={form.unit} required maxLength={10} onChange={set('unit')} />
          </label>
          <label className="field"><span>Сколько есть</span>
            <input type="number" min={0} value={form.quantity} onChange={set('quantity')} />
          </label>
        </div>
        <div className="row">
          <label className="field"><span>Минимум</span>
            <input type="number" min={0} value={form.minQuantity} onChange={set('minQuantity')} />
          </label>
          {!isAssistant(me) && (
            <label className="field"><span>Заплатили, сом</span>
              <input type="number" min={0} value={form.costSom} placeholder="необязательно" onChange={set('costSom')} />
            </label>
          )}
        </div>
        {choosesDoctor && (
          <label className="field"><span>Чей склад</span>
            <Select value={form.doctorId} onChange={set('doctorId')}>
              <option value="">Общий</option>
              {(me.doctors ?? []).filter((d) => d.active !== false && (!isAssistant(me) || me.assistantOf!.includes(d.id))).map((d) => <option key={d.id} value={d.id}>{d.fullName}</option>)}
            </Select>
          </label>
        )}
        {create.error && !Object.keys(create.error.fieldErrors).includes('name') && (
          <p className="error" role="alert">{Object.values(create.error.fieldErrors)[0] ?? create.error.message}</p>
        )}
        {kind === 'GOODS' && !isAssistant(me) && (
          <label className="field"><span>Цена продажи, сом за {form.unit || 'шт'}</span>
            <input inputMode="numeric" value={form.salePriceSom} placeholder="например, 450"
              onChange={(e) => setForm({ ...form, salePriceSom: e.target.value.replace(/\D/g, '') })} />
            <span className="hint small">Без цены товар не продаётся в оплате приёма</span>
          </label>
        )}
        <button type="submit" className="btn primary" disabled={create.isPending}>Добавить</button>
      </form>
    </aside>
  )
}

/**
 * «Годен до» материала (V367): ближайший срок того, что на полке. Ставит поставка со сроком; здесь — поправить или
 * снять (партию с ближним сроком израсходовали — впишите срок следующей).
 */
function ExpiryField({ supply: s }: { supply: Supply }) {
  const refresh = useRefresh()
  const [editing, setEditing] = useState(false)
  const [value, setValue] = useState(s.expiresOn ?? '')
  const save = useMutation<Supply, ApiError, string | undefined>({
    mutationFn: (expiresOn) => unwrap(api.PUT('/api/supplies/{id}/expiry', { params: { path: { id: s.id } }, body: { expiresOn } })),
    onSuccess: () => {
      setEditing(false)
      refresh()
    },
  })
  const e = expiryOf(s.expiresOn)
  if (!editing) {
    return (
      <p className="supply-expiry-line">
        {e ? <span className={`tone-${e.tone}`}>{s.expiresOn && e.soon ? `Годен до ${expiryDate(s.expiresOn)} — ${e.text}` : `Годен до ${expiryDate(s.expiresOn!)}`}</span>
          : <span className="hint">Срок годности не указан</span>}
        <EditButton label="Изменить срок годности" onClick={() => { setValue(s.expiresOn ?? ''); setEditing(true) }} />
      </p>
    )
  }
  return (
    <form className="form" aria-label="Срок годности" onSubmit={(ev) => { ev.preventDefault(); save.mutate(value || undefined) }}>
      <label className="field"><span>Годен до</span>
        <DateInput value={value} onChange={(ev) => setValue(ev.target.value)} />
      </label>
      {save.error && <p className="error" role="alert">{save.error.fieldErrors.expiresOn ?? save.error.message}</p>}
      <div className="row">
        <button type="submit" className="btn primary" disabled={save.isPending}>Сохранить</button>
        {s.expiresOn && <button type="button" className="btn" disabled={save.isPending} onClick={() => save.mutate(undefined)}>Снять срок</button>}
        <button type="button" className="link" onClick={() => setEditing(false)}>Отмена</button>
      </div>
    </form>
  )
}
