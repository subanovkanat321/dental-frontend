import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useState } from 'react'

import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { shortDate } from '../lib/time'
import { SpendingBlock } from './Spending'
import { PurchaseTab } from './purchase/PurchaseTab'
import { NewSupplyPanel, SupplyPanel } from './SupplyPanel'
import { DeliverySheet, type StockScope } from './DeliverySheet'
import { seesOwnPurchases } from '../lib/roles'
import { HeadSlotProvider, PageHead } from '../layout/PageHead'
import { useHeadSlot } from '../layout/headSlot'
import { EmptyState } from '../layout/EmptyState'
import { StockStart } from './StockStart'
import { StockSettings } from './StockSettings'
import { StockRecount } from './StockRecount'
import { takeSupplyToOpen } from '../lib/openSupply'
import { Select } from '../layout/Select'
import { Loading } from '../layout/Loading'
import { HelpHint } from '../help/HelpHint'
import { SectionTitle } from '../layout/section'
import { useSection } from '../layout/useSection'
import { rowOpen } from '../lib/rowClick'
import { expiryOf } from './expiry'

type Me = Schemas['BookingViewsMe']
type Supply = Schemas['SupplyView']

type Side = { kind: 'supply'; id: number } | { kind: 'new' } | { kind: 'delivery' } | null

/**
 * «Склад»: материалы таблицей — что заканчивается, сверху и красным; карточка справа: списать,
 * принять поставку, настроить минимум, история. «Свой склад у каждого врача» (V61): врач видит
 * свой и общий, админ и регистратура — весь или выбранного врача. Права проверяет сервер.
 */
/** initialSupply — кнопка бота «Открыть склад» в сигнале «заканчивается»: сразу этот материал. */
export function StockPage({ me, initialSupply }: {
  me: Me
  initialSupply?: number
}) {
  const client = useQueryClient()
  const separate = Boolean(me.clinic?.separateSupplies)
  const choosesDoctor = separate && (me.admin || me.reception || me.doctorId == null)
  const doctors = (me.doctors ?? []).filter((d) => d.active !== false)
  // Чей склад: весь, только общий или врача
  const [owner, setOwner] = useState<'' | 'shared' | number>('')
  const doctorId = typeof owner === 'number' ? owner : null
  // Подраздел: материалы или «Расходы на склад» (руководителю) — в меню слева, адрес #/stock/<подраздел>
  const { sub, subTitle } = useSection('stock', me)
  const [query, setQuery] = useState('')
  const [lowOnly, setLowOnly] = useState(false)
  // «Срок годности»: просроченные и истекающие в ближайшие 30 дней (V367)
  const [expiringOnly, setExpiringOnly] = useState(false)
  const [side, setSide] = useState<Side>(initialSupply ? { kind: 'supply', id: initialSupply } : null)
  const close = useCallback(() => setSide(null), [setSide])

  const supplies = useQuery({
    // «Расходы на склад» — весь видимый склад (без фильтра «Чей склад»): из списка открывают любой материал
    queryKey: ['supplies', sub === 'spending' ? null : doctorId],
    queryFn: () => unwrap(api.GET('/api/supplies', { params: { query: sub === 'spending' || doctorId == null ? {} : { doctorId } } })),
    // Сменили фильтр «Чей склад» — карточка открытого материала не закрывается, пока грузится новый список
    placeholderData: keepPreviousData,
  })
  // Быстрое «−1» прямо в списке: взяли одну карпулу — не открывая карточку
  // Списали не то — «Вернуть» несколько секунд (пересчёт +1, как «вернуть» на приёме)
  const [taken, setTaken] = useState<Supply | null>(null)
  const take = useMutation<Supply, ApiError, Supply>({
    mutationFn: (s) => unwrap(api.POST('/api/supplies/{id}/move', { params: { path: { id: s.id } }, body: { delta: -1 } })),
    onSuccess: (_, s) => {
      setTaken(s)
      void client.invalidateQueries({ queryKey: ['supplies'] })
    },
  })
  const giveBack = useMutation<Supply, ApiError, Supply>({
    mutationFn: (s) => unwrap(api.POST('/api/supplies/{id}/move', { params: { path: { id: s.id } }, body: { delta: 1, reason: 'CORRECTION' } })),
    onSuccess: () => {
      setTaken(null)
      void client.invalidateQueries({ queryKey: ['supplies'] })
      void client.invalidateQueries({ queryKey: ['supply-history'] })
    },
  })
  useEffect(() => {
    if (!taken) return
    const t = setTimeout(() => setTaken(null), 8000)
    return () => clearTimeout(t)
  }, [taken])
  // «Внести остаток?» из карточки приёма («Не хватило: …») — открыть этот материал, когда пришли на склад
  useEffect(() => {
    const open = () => {
      const id = takeSupplyToOpen()
      if (id != null) setSide({ kind: 'supply', id })
    }
    open()
    window.addEventListener('hashchange', open)
    return () => window.removeEventListener('hashchange', open)
  }, [])
  const [settingsOpen, setSettingsOpen] = useState(false)
  // «Пересчитать склад» списком — вместо таблицы материалов, по тому же фильтру «Чей склад»
  const [recount, setRecount] = useState(false)

  const all = supplies.data ?? []
  const text = query.trim().toLowerCase()
  const shown = all
    .filter((s) => (!lowOnly || s.low) && (!expiringOnly || expiryOf(s.expiresOn)?.soon) && (!text || s.name?.toLowerCase().includes(text)) && (owner !== 'shared' || s.doctorId == null))
    // Заканчивается — сверху: это то, что надо заказать сегодня
    .sort((a, b) => Number(b.low) - Number(a.low) || (a.name ?? '').localeCompare(b.name ?? '', 'ru'))
  const low = all.filter((s) => s.low).length
  const expiring = all.filter((s) => expiryOf(s.expiresOn)?.soon).length
  const selected = side?.kind === 'supply' ? all.find((s) => s.id === side.id) ?? null : null

  const [slot, setSlot] = useHeadSlot()
  const title = <SectionTitle page="stock" title="Склад" subTitle={subTitle} hint={<HelpHint hint="stock" />} />
  if (sub === 'purchase') {
    // «Заказ»: список к закупке по поставщикам (src/stock/purchase); материалы — для «＋ В заказ»
    // «⋯ → Поставить минимум» у позиции — карточка материала справа, как в «Материалах»
    return (
      <div className={selected ? 'schedule with-panel' : 'schedule'}>
        <section className="schedule-main">
          <HeadSlotProvider slot={slot}>
            <PageHead title={title} slotRef={setSlot} />
            <PurchaseTab me={me} supplies={all} onOpenSupply={(id) => setSide({ kind: 'supply', id })} />
          </HeadSlotProvider>
        </section>
        {selected && <SupplyPanel key={selected.id} supply={selected} me={me} onClose={close} />}
      </div>
    )
  }
  if (sub === 'spending') {
    // «Мои закупки» врача — только его склад; руководитель независимой клиники — только общий
    // (личные склады — закупки врачей); при «своём складе» и всех врачах — выбор склада
    const own = seesOwnPurchases(me)
    const scope: StockScope = own ? 'mine' : me.clinic?.independentDoctors ? 'clinic' : separate ? 'choose' : 'all'
    const panel = selected || side?.kind === 'delivery'
    return (
      <div className={panel ? 'schedule with-panel' : 'schedule'}>
        <section className="schedule-main">
          <HeadSlotProvider slot={slot}>
            <PageHead title={title} slotRef={setSlot} />
            <SpendingBlock own={own} separate={separate && scope !== 'clinic'}
              canOpen={(id) => all.some((s) => s.id === id)}
              onOpen={(id) => setSide({ kind: 'supply', id })} onAdd={() => setSide({ kind: 'delivery' })} />
          </HeadSlotProvider>
        </section>
        {selected && <SupplyPanel key={selected.id} supply={selected} me={me} onClose={close} />}
        {side?.kind === 'delivery' && <DeliverySheet me={me} supplies={all} scope={scope} onClose={close} />}
      </div>
    )
  }

  return (
    <div className={side && side.kind !== 'delivery' ? 'schedule with-panel' : 'schedule'}>
      <section className="schedule-main">
        <PageHead title={title}>
          <input type="search" className="search" aria-label="Поиск материала" placeholder="Название" value={query}
            onChange={(e) => setQuery(e.target.value)} />
          {choosesDoctor && doctors.length > 0 && (
            <Select aria-label="Чей склад" value={owner} onChange={(e) => {
              const v = e.target.value
              setOwner(v === '' || v === 'shared' ? v : Number(v))
            }}>
              <option value="">Весь склад</option>
              <option value="shared">Общий</option>
              {doctors.map((d) => <option key={d.id} value={d.id}>{d.fullName}</option>)}
            </Select>
          )}
          <label className="check">
            <input type="checkbox" checked={lowOnly} onChange={(e) => setLowOnly(e.target.checked)} />
            Только заканчивается{low ? ` (${low})` : ''}
          </label>
          {/* Фильтр — когда хоть у одного материала срок близко или прошёл; включён — не прячем, чтобы снять */}
          {(expiring > 0 || expiringOnly) && (
            <label className="check">
              <input type="checkbox" checked={expiringOnly} onChange={(e) => setExpiringOnly(e.target.checked)} />
              Срок годности{expiring ? ` (${expiring})` : ''}
            </label>
          )}
          {/* Один склад / свой у врача, «списывать по норме» и «кто ведёт закупки» — в «⚙ Настройки склада» (2026-12-03) */}
          {me.admin && (
            <button type="button" className="btn ghost" aria-expanded={settingsOpen} aria-label="Настройки склада"
              title="Настройки склада" onClick={() => setSettingsOpen(!settingsOpen)}>⚙ Настройки</button>
          )}
          {all.length > 0 && (
            <button type="button" className="btn" aria-pressed={recount} onClick={() => setRecount(!recount)}
              title="Посчитать всё на полках и вписать — разница с учётом запишется поправкой «пересчёт»">Пересчитать склад</button>
          )}
          <button type="button" className="btn primary push" onClick={() => setSide({ kind: 'new' })}
            title="Новая позиция на складе: материал или инструмент, которого ещё нет в списке. Пришла поставка — нажмите на материал в списке → «＋ Пришла поставка»">＋ Новый материал</button>
        </PageHead>
        {/* «＋ Новый материал» — новая позиция; пришла поставка уже имеющегося — через сам материал
            (подсказка «?» у заголовка и у кнопки — отдельной строкой над таблицей не стоит) */}

        {me.admin && settingsOpen && <StockSettings />}
        {supplies.isPending && <Loading />}
        {supplies.error && <p className="error">{supplies.error.message}</p>}
        {/* Пустой склад — «Заполнить склад за минуту» (вместо «типового набора» с выдуманными поставками, 2026-12-03) */}
        {supplies.isSuccess && all.length === 0 && <StockStart me={me} onNew={() => setSide({ kind: 'new' })} />}
        {recount && all.length > 0 && (
          <StockRecount supplies={all.filter((s) => owner !== 'shared' || s.doctorId == null)} onClose={() => setRecount(false)} />
        )}
        {!recount && all.length > 0 && shown.length === 0 && <EmptyState compact title="Ничего не нашли" />}
        {take.error && <p className="error" role="alert">{take.error.fieldErrors.delta ?? take.error.message}</p>}
        {taken && (
          <div className="undo" role="status">
            <span>Списано 1 {taken.unit}: {taken.name}</span>
            <button type="button" className="btn small" disabled={giveBack.isPending} onClick={() => giveBack.mutate(taken)}>Вернуть</button>
          </div>
        )}
        {giveBack.error && <p className="error" role="alert">{giveBack.error.message}</p>}
        {!recount && shown.length > 0 && (
          <table className="table" aria-label="Материалы">
            <thead>
              <tr>
                <th>Материал</th>
                <th>Осталось</th>
                <th>Минимум</th>
                {separate && <th>Чей</th>}
                <th>Заказ</th>
                <th><span className="sr-only">Списать</span></th>
              </tr>
            </thead>
            <tbody>
              {shown.map((s: Supply) => (
                <tr key={s.id} {...rowOpen(() => setSide({ kind: 'supply', id: s.id }), selected?.id === s.id && 'active')}>
                  <td><button type="button" className="row-link" onClick={() => setSide({ kind: 'supply', id: s.id })}>{s.name}</button>
                    <ExpiryNote expiresOn={s.expiresOn} /></td>
                  {/* Остаток 0 и не «заканчивается» — материал из стартового набора, остаток ещё не вносили (сервер: fresh) */}
                  <td className={`nowrap strong ${s.quantity === 0 && !s.low ? 'hint' : s.quantity === 0 ? 'tone-bad' : s.low ? 'tone-wait' : ''}`}>
                    {s.quantity === 0 && !s.low ? 'не внесён' : s.quantity === 0 ? 'закончился' : `${s.quantity} ${s.unit}${s.low ? ' · мало' : ''}`}
                  </td>
                  <td className="hint nowrap">{s.minQuantity} {s.unit}</td>
                  {separate && <td className="hint">{s.doctorName ?? 'общий'}</td>}
                  <td className="hint">{s.orderedAt ? (s.dismissed ? 'не заказываем до пополнения' : `заказан ${shortDate(s.orderedAt)}${s.orderedBy ? ` · ${s.orderedBy}` : ''}`) : s.low ? 'нужно заказать' : ''}</td>
                  <td className="r">
                    {s.quantity > 0 && (
                      <button type="button" className="btn small" aria-label={`Списать 1: ${s.name}`} disabled={take.isPending}
                        onClick={() => take.mutate(s)}>−1</button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
      {selected && <SupplyPanel key={selected.id} supply={selected} me={me} onClose={close} onMoved={(s) => {
        // Перенесли из склада, который сейчас выбран в фильтре, — показать весь, чтобы карточка осталась
        if ((doctorId != null && s.doctorId !== doctorId) || (owner === 'shared' && s.doctorId != null)) setOwner('')
      }} />}
      {side?.kind === 'new' && (
        <NewSupplyPanel me={me} doctorId={doctorId} onClose={close} onCreated={(s) => setSide({ kind: 'supply', id: s.id })} />
      )}
    </div>
  )
}

/** Под названием материала: «просрочен» / «истекает через 12 дней»; далёкий срок в списке не показываем. */
function ExpiryNote({ expiresOn }: { expiresOn?: string }) {
  const e = expiryOf(expiresOn)
  if (!e?.soon) return null
  return <span className={`supply-expiry small tone-${e.tone}`}>{e.text}</span>
}
