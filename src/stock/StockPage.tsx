import { DoctorFilter } from '../layout/DoctorFilter'
import { doctorOptions } from '../layout/doctorOptions'
import { SHARED_OPTION } from './ownerOption'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import './stockSort.css'
import { useCallback, useEffect, useState } from 'react'

import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { shortDate, somText } from '../lib/time'
import { SpendingBlock } from './Spending'
import { SterilizationTab } from './SterilizationTab'
import { PurchaseTab } from './purchase/PurchaseTab'
import { StocktakeTab } from './stocktake/StocktakeTab'
import { NewSupplyPanel, SupplyPanel } from './SupplyPanel'
import { DeliverySheet, type StockScope } from './DeliverySheet'
import { InvoicePanel } from './InvoicePanel'
import { isAssistant, seesAllMoney, seesOwnPurchases } from '../lib/roles'
import { HeadSlotProvider, PageHead } from '../layout/PageHead'
import { useHeadSlot } from '../layout/headSlot'
import { EmptyState } from '../layout/EmptyState'
import { StockStart } from './StockStart'
import { AutoSpendHint } from './AutoSpendHint'
import { StockSettings } from './StockSettings'
import { StockRecount } from './StockRecount'
import { takeSupplyToOpen } from '../lib/openSupply'
import { Loading } from '../layout/Loading'
import { HelpHint } from '../help/HelpHint'
import { SectionTitle } from '../layout/section'
import { useSection } from '../layout/useSection'
import { rowOpen } from '../lib/rowClick'
import { expiryOf } from './expiry'
import { kindOf, markup, type SupplyKind } from './kind'

type Me = Schemas['BookingViewsMe']
type Supply = Schemas['SupplyView']

type Side = { kind: 'supply'; id: number } | { kind: 'new' } | { kind: 'delivery' } | { kind: 'invoice' } | null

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
  // Порядок по умолчанию — «заканчивается» сверху; клик по заголовку — по названию, остатку или минимуму (ещё клик — обратно)
  const [order, setOrder] = useState<Order>(null)
  // «Срок годности»: просроченные и истекающие в ближайшие 30 дней (V367)
  const [expiringOnly, setExpiringOnly] = useState(false)
  // Вкладка «Материалы / Товары» (V396): склад один, список, поиск, фильтры, пересчёт и «＋ Новый» — внутри вкладки
  const [tab, setTab] = useState<SupplyKind>('MATERIAL')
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
  // «Чей склад» → Общий — и счётчики вкладок, и список по общему складу
  const owned = all.filter((s) => owner !== 'shared' || s.doctorId == null)
  const inTab = owned.filter((s) => kindOf(s) === tab)
  const goodsTab = tab === 'GOODS'
  const seesMoney = !isAssistant(me)
  const shown = inTab
    .filter((s) => (!lowOnly || s.low) && (!expiringOnly || expiryOf(s.expiresOn)?.soon) && (!text || s.name?.toLowerCase().includes(text)))
    // Заканчивается — сверху: это то, что надо заказать сегодня
    .sort((a, b) => {
      const byName = (a.name ?? '').localeCompare(b.name ?? '', 'ru')
      if (!order) return Number(b.low) - Number(a.low) || byName
      const key = order.by === 'name' ? byName : order.by === 'quantity' ? a.quantity - b.quantity : a.minQuantity - b.minQuantity
      return (order.desc ? -key : key) || byName
    })
  const low = inTab.filter((s) => s.low).length
  const expiring = inTab.filter((s) => expiryOf(s.expiresOn)?.soon).length
  const selected = side?.kind === 'supply' ? all.find((s) => s.id === side.id) ?? null : null
  // Открыли позицию другого вида (кнопка бота, «Внести остаток?», переключили «Материал / Товар» в карточке) — та вкладка
  const selectedKind = selected && sub !== 'purchase' && sub !== 'spending' && sub !== 'sterilization' && sub !== 'stocktake' ? kindOf(selected) : null
  // Подстройка состояния во время рендера (React: «adjusting state when a prop changes»), без лишнего эффекта
  const [shownKind, setShownKind] = useState<SupplyKind | null>(null)
  if (selectedKind !== shownKind) {
    setShownKind(selectedKind)
    if (selectedKind) setTab(selectedKind)
  }
  const pickTab = (next: SupplyKind) => {
    setTab(next)
    // Карточка позиции другого вида закрывается; новая позиция — уже нового вида
    if (side?.kind === 'supply' && selected && kindOf(selected) !== next) setSide(null)
  }

  const [slot, setSlot] = useHeadSlot()
  const title = <SectionTitle page="stock" title="Склад" subTitle={subTitle} hint={<HelpHint hint="stock" />} />
  if (sub === 'sterilization') {
    return (
      <div className="schedule">
        <section className="schedule-main">
          <HeadSlotProvider slot={slot}>
            <PageHead title={title} slotRef={setSlot} />
            <SterilizationTab canDelete={seesAllMoney(me)} />
          </HeadSlotProvider>
        </section>
      </div>
    )
  }
  if (sub === 'stocktake') {
    // «Инвентаризация»: пересчёт склада документом (src/stock/stocktake) — список, лист пересчёта, проведённые
    return (
      <div className="schedule">
        <section className="schedule-main">
          <HeadSlotProvider slot={slot}>
            <PageHead title={title} slotRef={setSlot} />
            <StocktakeTab me={me} />
          </HeadSlotProvider>
        </section>
      </div>
    )
  }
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
        <PageHead title={title} className="stock-head">
          {/* Вид — первым: «Материалы / Товары» решают, что ниже в списке, и что заводит «＋ Новый» */}
          {all.length > 0 && (
            <div className="segments tabs stock-kinds" role="group" aria-label="Что на складе">
              <button type="button" aria-pressed={!goodsTab} onClick={() => pickTab('MATERIAL')}
                title="Расходники для приёмов: списание, нормы услуг, себестоимость">Материалы · {owned.length - owned.filter((s) => kindOf(s) === 'GOODS').length}</button>
              <button type="button" aria-pressed={goodsTab} onClick={() => pickTab('GOODS')}
                title="Щётки, пасты, ирригаторы — продаются пациентам в оплате приёма («＋ Товар»)">Товары · {owned.filter((s) => kindOf(s) === 'GOODS').length}</button>
            </div>
          )}
          <input type="search" className="search" aria-label={goodsTab ? 'Поиск товара' : 'Поиск материала'} placeholder="Название" value={query}
            onChange={(e) => setQuery(e.target.value)} />
          {choosesDoctor && doctors.length > 0 && (
            <DoctorFilter label="Чей склад" value={owner === '' ? null : owner} onChange={(v) => setOwner(v ?? '')}
              options={[SHARED_OPTION, ...doctorOptions(doctors, { me })]} all={{ label: 'Весь склад', icon: '🏥' }} />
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
          {/* Приход по накладной — с суммами: ассистенту (денег склада не видит) не показываем, сервер тоже не пустит */}
          {seesMoney && (
            <button type="button" className="btn" onClick={() => setSide({ kind: 'invoice' })}
              title="Сфотографируйте накладную — ИИ выпишет позиции, вы проверите и оформите приход">📷 Приход по накладной</button>
          )}
          <button type="button" className="btn primary push" onClick={() => setSide({ kind: 'new' })}
            title={goodsTab ? 'Новый товар для продажи пациентам: щётка, паста, ирригатор. Пришла поставка — нажмите на товар → «＋ Пришла поставка»'
              : 'Новая позиция на складе: материал или инструмент, которого ещё нет в списке. Пришла поставка — нажмите на материал в списке → «＋ Пришла поставка»'}>
            {goodsTab ? '＋ Новый товар' : '＋ Новый материал'}</button>
        </PageHead>
        {/* «＋ Новый материал» — новая позиция; пришла поставка уже имеющегося — через сам материал
            (подсказка «?» у заголовка и у кнопки — отдельной строкой над таблицей не стоит) */}

        {me.admin && settingsOpen && <StockSettings />}
        {me.admin && !settingsOpen && <AutoSpendHint counted={all.some((s) => s.quantity > 0 && s.kind !== 'GOODS')} />}
        {supplies.isPending && <Loading />}
        {supplies.error && <p className="error">{supplies.error.message}</p>}
        {/* Пустой склад — «Заполнить склад за минуту» (вместо «типового набора» с выдуманными поставками, 2026-12-03) */}
        {supplies.isSuccess && all.every((s) => s.quantity === 0 && !s.low) && <StockStart me={me} onNew={() => setSide({ kind: 'new' })} />}
        {recount && all.length > 0 && (
          <StockRecount supplies={inTab} onClose={() => setRecount(false)} />
        )}
        {/* Пустая вкладка «Товары» — что сюда класть и как продавать: это и есть вход в продажу товаров */}
        {!recount && all.length > 0 && inTab.length === 0 && (goodsTab
          ? <EmptyState compact title="Товаров пока нет">Щётки, пасты, ирригаторы — «＋ Новый товар» и цена продажи. Продают в оплате приёма: «＋ Товар».</EmptyState>
          : <EmptyState compact title="Материалов пока нет" />)}
        {!recount && inTab.length > 0 && shown.length === 0 && <EmptyState compact title="Ничего не нашли" />}
        {take.error && <p className="error" role="alert">{take.error.fieldErrors.delta ?? take.error.message}</p>}
        {taken && (
          <div className="undo" role="status">
            <span>Списано 1 {taken.unit}: {taken.name}</span>
            <button type="button" className="btn small" disabled={giveBack.isPending} onClick={() => giveBack.mutate(taken)}>Вернуть</button>
          </div>
        )}
        {giveBack.error && <p className="error" role="alert">{giveBack.error.message}</p>}
        {!recount && shown.length > 0 && (
          <table className="table" aria-label={goodsTab ? 'Товары' : 'Материалы'}>
            <thead>
              <tr>
                <SortTh by="name" order={order} onSort={setOrder}>{goodsTab ? 'Товар' : 'Материал'}</SortTh>
                <SortTh by="quantity" order={order} onSort={setOrder}>Осталось</SortTh>
                {goodsTab && <th>Цена</th>}
                {goodsTab && seesMoney && <th>Наценка</th>}
                {!goodsTab && <SortTh by="min" order={order} onSort={setOrder}>Минимум</SortTh>}
                {separate && <th>Склад</th>}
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
                  {goodsTab && (
                    <td data-label="Цена" className={`nowrap ${s.salePriceSom ? '' : 'tone-wait'}`}>
                      {s.salePriceSom ? somText(s.salePriceSom) : 'нет цены'}
                    </td>
                  )}
                  {goodsTab && seesMoney && <td data-label="Наценка" className="hint nowrap"><MarkupText supply={s} /></td>}
                  {!goodsTab && <td className="hint nowrap">{s.minQuantity} {s.unit}</td>}
                  {separate && <td className="hint">{s.doctorName ?? 'общий'}</td>}
                  <td className="hint">{s.orderedAt ? (s.dismissed ? 'не заказываем до пополнения' : `заказан ${shortDate(s.orderedAt)}${s.orderedBy ? ` · ${s.orderedBy}` : ''}`) : s.low ? 'нужно заказать' : ''}</td>
                  <td className="r">
                    {/* Товар уходит продажей в оплате приёма («＋ Товар»), не «−1»: иначе деньги мимо кассы */}
                    {s.quantity > 0 && !goodsTab && (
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
      {side?.kind === 'invoice' && <InvoicePanel me={me} supplies={all} doctorId={doctorId} onClose={close} />}
      {side?.kind === 'new' && (
        <NewSupplyPanel me={me} doctorId={doctorId} kind={tab} onClose={close} onCreated={(s) => setSide({ kind: 'supply', id: s.id })} />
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

/** Наценка товара: «+150 сом · +60 %»; без закупочной цены или цены продажи — прочерк. */
function MarkupText({ supply: s }: { supply: Supply }) {
  const m = markup(s.salePriceSom, s.unitCostSom)
  if (!m) return <span title="Нет цены продажи или суммы закупки">—</span>
  return <span className={m.som < 0 ? 'tone-bad' : undefined}>{m.som >= 0 ? '+' : '−'}{somText(Math.abs(m.som))}{m.percent != null ? ` · ${m.percent >= 0 ? '+' : ''}${m.percent} %` : ''}</span>
}

type Order = { by: 'name' | 'quantity' | 'min'; desc: boolean } | null

/** Заголовок столбца, по которому можно отсортировать: первый клик — по возрастанию, второй — по убыванию, третий — сброс. */
function SortTh({ by, order, onSort, children }: { by: 'name' | 'quantity' | 'min'; order: Order; onSort: (o: Order) => void; children: string }) {
  const mine = order?.by === by
  const next = () => onSort(!mine ? { by, desc: false } : !order.desc ? { by, desc: true } : null)
  return (
    <th aria-sort={mine ? (order.desc ? 'descending' : 'ascending') : 'none'}>
      <button type="button" className="th-sort" onClick={next}>{children}{mine ? (order.desc ? ' ↓' : ' ↑') : ''}</button>
    </th>
  )
}
