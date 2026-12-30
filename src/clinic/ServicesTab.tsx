import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ask } from '../lib/confirm'
import { Fragment, useCallback, useEffect, useState, type FormEvent, type KeyboardEvent, type ReactNode } from 'react'

import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { SaveBar } from '../layout/SaveBar'
import { useClose } from '../lib/useClose'
import { confirmLeave, useDirty } from '../lib/unsaved'
import { canEditPrices, canEditServices, isAssistant, PRICES_BY_HEAD } from '../lib/roles'
import { looseLabel, looseVariants, priceRows, type PriceRow } from '../lib/serviceVariants'
import { plural } from '../lib/plural'
import { somNumber, somText } from '../lib/time'
import { ServiceMemo } from './MemosTab'
import { ServiceSupplies } from './ServiceSupplies'
import { StarterCard, StarterPanel } from './StarterPanel'
import { PricePhotoPanel } from './PricePhotoPanel'
import { durationError, groupLabel, groupServices, monthsText, nameMatches, PRICE_UNITS, priceText, recallChoices, SERVICE_GROUPS, type ServiceGroup } from './services'
import { termChoices, termText } from '../warranty/text'
import '../warranty/warranty.css'
import { Select } from '../layout/Select'
import { useRefreshServices } from './useRefreshServices'
import { VariantsPanel } from './VariantsPanel'
import { EmptyState } from '../layout/EmptyState'
import { clearServiceToOpen, serviceToOpen } from '../lib/openService'
import { Loading } from '../layout/Loading'
import { useDebounced } from '../lib/useDebounced'
import { rowOpen } from '../lib/rowClick'
import '../switch.css'

type Me = Schemas['BookingViewsMe']
type Service = Schemas['ServiceTypeView']

/** Срок профосмотра клиники по умолчанию (V136); undefined — ещё загружается. */
function useClinicRecall(): number | undefined {
  return useClinicRecalls()?.all
}

/** Сроки профосмотра клиники: всем (V136) и детям до 18 (V311 бэкенда, 3–6; нет в ответе — 6). */
function useClinicRecalls(): { all: number; kids: number } | undefined {
  const clinic = useQuery({ queryKey: ['clinic'], queryFn: () => unwrap(api.GET('/api/clinic')) })
  return clinic.data ? { all: clinic.data.recallMonths, kids: clinic.data.kidsRecallMonths ?? 6 } : undefined
}

/** «Профосмотр детям»: 3–6 месяцев. */
const KIDS_RECALL = [3, 4, 5, 6]

/**
 * Включить услугу из «справочника клиники» (active = false → true): она снова в прайсе — её видят пациент
 * при самозаписи и сотрудник в «Новой записи», плане лечения и оплате. Остальные поля — как были
 * (старую категорию не шлём — сервер её оставит).
 */
function useEnableService() {
  const refresh = useRefreshServices()
  return useMutation<Service, ApiError, Service>({
    mutationFn: (s) => unwrap(api.PUT('/api/service-types/{id}', {
      params: { path: { id: s.id } },
      body: {
        name: s.name, group: s.group, durationMinutes: s.durationMinutes, active: true,
        priceSom: s.priceSom ?? undefined, recallMonths: s.recallMonths ?? undefined,
      },
    })),
    onSuccess: refresh,
  })
}

/**
 * «Услуги и цены»: сверху прайс — показываемые услуги (их выбирают пациент при самозаписи и сотрудники
 * в записи, плане и оплате), группами по разделам. Ниже свёрнуто «Ещё в справочнике клиники» — скрытые
 * (active = false): не в прайсе, но на месте, «Включить» возвращает. «＋ Добавить услугу из справочника» —
 * полный справочник Tish: отметить типовые и вписать цены.
 */
/** header — шапка страницы «Клиника» (вкладки): карточка справа — соседняя колонка сетки. */
export function ServicesTab({ me, header, onPanel }: { me: Me; header: ReactNode; onPanel: (open: boolean) => void }) {
  const list = useQuery({ queryKey: ['service-types'], queryFn: () => unwrap(api.GET('/api/service-types')) })
  const refresh = useRefreshServices()
  // Пришли из карточки приёма «Настроить материалы услуги» — сразу открыта эта услуга
  const [opened, setOpenedState] = useState<number | 'new' | 'catalog' | 'starter' | 'photo' | null>(serviceToOpen)
  const setOpened = useCallback((next: number | 'new' | 'catalog' | 'starter' | 'photo' | null) => {
    setOpenedState(next)
    onPanel(next != null)
  }, [onPanel])
  const close = useCallback(() => setOpened(null), [setOpened])
  // «Варианты»: одна услуга разной сложности или количества — своя карточка вместо карточки услуги
  const [family, setFamily] = useState<{ base: string; items: Service[]; labels?: string[] } | null>(null)
  const openFamily = (base: string, items: Service[], labels?: string[]) => {
    setOpenedState(null)
    setFamily({ base, items, labels })
    onPanel(true)
  }
  const closeFamily = () => { setFamily(null); onPanel(false) }
  const openService = (id: number) => { if (confirmLeave()) { setFamily(null); setOpened(id) } }
  useEffect(() => {
    if (serviceToOpen() == null) return
    clearServiceToOpen()
    onPanel(true)
  }, [onPanel])
  const everything = list.data ?? []
  // Прайс — показываемые; скрытые — ниже, в «Ещё в справочнике клиники»
  const services = everything.filter((s) => s.active !== false)
  const hidden = everything.filter((s) => s.active === false)
  // Поиск и раздел — мгновенно, на фронте: услуг у клиники десятки, а не тысячи
  const [query, setQuery] = useState('')
  const [group, setGroup] = useState<ServiceGroup | ''>('')
  const found = services.filter((s) => nameMatches(s.name, query))
  const hiddenFound = hidden.filter((s) => nameMatches(s.name, query) && (!group || (s.group ?? 'OTHER') === group))
  const counts = new Map(groupServices(found).map((g) => [g.group, priceRows(g.items).length]))
  const shown = group ? found.filter((s) => (s.group ?? 'OTHER') === group) : found
  // Разделы сворачиваются: услуг десятки — без этого до нужного раздела долго листать. Сначала свёрнуты, если
  // услуг много; при поиске и выбранном разделе — всё раскрыто (иначе найденное спрятано)
  const [toggled, setToggled] = useState<Set<ServiceGroup>>(new Set())
  const foldByDefault = services.length > 12
  const isOpen = (g: ServiceGroup) => Boolean(query.trim() || group) || (foldByDefault ? toggled.has(g) : !toggled.has(g))
  const toggle = (g: ServiceGroup) => setToggled((prev) => {
    const next = new Set(prev)
    if (next.has(g)) next.delete(g)
    else next.add(g)
    return next
  })
  // Открыть услугу (материалы, памятка) — и врачу; прайс (добавить, цена, «В прайсе») — руководитель
  const editable = canEditServices(me)
  const prices = canEditPrices(me)
  const openedService = typeof opened === 'number' ? everything.find((s) => s.id === opened) : undefined
  // Себестоимость материалов (нормы × средняя цена покупки): ассистенту денег склада не показываем, как и сервер
  const costs = useQuery({
    queryKey: ['service-supply-costs'],
    queryFn: () => unwrap(api.GET('/api/service-types/supply-costs')),
    enabled: !isAssistant(me),
    staleTime: 60_000,
  })
  const costOf = new Map((costs.data ?? []).map((c) => [c.serviceTypeId, c]))

  return (
    <>
      <section className="schedule-main">
      {header}
      {/* «Заполнить по умолчанию» — и врачу: памятки и материалы услуг (типовые услуги с ценами — только руководителю) */}
      {editable && (everything.length > 0 || Boolean(me.admin)) && <StarterCard admin={Boolean(me.admin)} onOpen={() => { setFamily(null); setOpened('starter') }} />}
      <section className="card-block">
        <div className="block-head">
          <div>
            <p className="price-lead">В прайсе — основные услуги. Делаете что-то ещё — включите из справочника.</p>
            <p className="hint small">Из прайса выбирают пациенты в боте и на сайте и вы — в записи, плане лечения и оплате.
              Цены общие для клиники; в карточке врача — какие услуги он делает.</p>
            {!prices && <p className="hint small" role="note">{PRICES_BY_HEAD}.</p>}
            {/* «Лечение каналов (1)…(4)» четырьмя строками — собрать в одну услугу с вариантами (владелец 2026-12-23) */}
            {prices && looseVariants(services).map((g) => (
              <p key={g.base} className="variants-hint" role="note">
                <span>«{g.base}» занимает {g.items.length} {plural(g.items.length, 'строку', 'строки', 'строк')} прайса</span>
                <button type="button" className="btn small" aria-label={`Собрать в одну услугу: ${g.base}`}
                  onClick={() => openFamily(g.base, g.items, g.items.map((s) => looseLabel(s.name)))}>Собрать в одну услугу</button>
              </p>
            ))}
          </div>
          {/* Прайс меняет руководитель; остальным сервер ответит 403: только список */}
          {prices && (
            <span className="actions">
              <button type="button" className="btn primary" onClick={() => { setFamily(null); setOpened('catalog') }}>＋ Добавить услугу из справочника</button>
              <button type="button" className="btn" onClick={() => { setFamily(null); setOpened('new') }}>＋ Своя услуга</button>
              <button type="button" className="btn" onClick={() => { setFamily(null); setOpened('photo') }}>📷 Загрузить прайс (фото или PDF)</button>
            </span>
          )}
        </div>
        {list.error && <p className="error">{list.error.message}</p>}
        {services.length > 0 && (
          <div className="service-filter">
            <input type="search" aria-label="Найти услугу" placeholder="Найти услугу" value={query} onChange={(e) => setQuery(e.target.value)} />
            {/* Разделы с количеством; на телефоне ряд листается вбок, страница — нет */}
            <div className="service-chips" role="group" aria-label="Разделы">
              <button type="button" className="chip" aria-pressed={!group} onClick={() => setGroup('')}>Все · {priceRows(found).length}</button>
              {SERVICE_GROUPS.filter(([code]) => counts.has(code) || code === group).map(([code, label]) => (
                <button key={code} type="button" className="chip" aria-pressed={code === group}
                  onClick={() => setGroup(code === group ? '' : code)}>{label} · {counts.get(code) ?? 0}</button>
              ))}
            </div>
          </div>
        )}
        {list.isPending ? <Loading /> : services.length ? shown.length ? (
          <table className="table services-table" aria-label="Услуги">
            <thead><tr><th>Услуга</th><th className="r">Длительность</th><th className="r">Цена</th><th className="r">Профосмотр</th></tr></thead>
            <tbody>
              {groupServices(shown).map(({ group: g, items: all }) => {
                const items = priceRows(all)
                // Одна услуга в разделе — показываем сразу, без сворачивания: лишнее нажатие ради одной строки
                const single = items.length === 1
                const open = single || isOpen(g)
                return (
                <Fragment key={g}>
                  <tr className="group-row">
                    <th colSpan={4} scope="colgroup">
                      {single
                        ? <span className="group-toggle group-single">{groupLabel(g)}</span>
                        : (
                          <button type="button" className="group-toggle" aria-expanded={open} onClick={() => toggle(g)}>
                            <span className="group-chev" aria-hidden="true">{open ? '▾' : '▸'}</span> {`${groupLabel(g)} · ${items.length}`}
                          </button>
                          )}
                    </th>
                  </tr>
                  {open && items.map((row) => row.variants.length > 1 ? (
                    <FamilyRow key={row.key} row={row} active={family?.base === row.base || row.variants.some((s) => s.id === opened)}
                      onOpen={prices ? () => openFamily(row.base!, row.variants) : undefined} onVariant={editable && !prices ? openService : undefined} />
                  ) : [row.first].map((s) => (
                    <tr key={s.id} {...rowOpen(editable && (() => openService(s.id)), s.id === opened && 'active')}>
                      <td>{editable ? <button type="button" className="row-link" onClick={() => openService(s.id)}>{s.name}</button> : s.name}
                        {/* Срок гарантии — мелко под названием: отдельная колонка не помещается на телефоне */}
                        {s.warrantyMonths != null && <span className="hint small service-warranty">🛡 гарантия {termText(s.warrantyMonths)}</span>}</td>
                      <td className="r num nowrap">{s.durationMinutes} мин</td>
                      <td className="r num nowrap">{priceText(s.priceSom) ?? '—'}{s.priceUnit && priceText(s.priceSom) && <span className="hint small"> {s.priceUnit}</span>}
                        <MarginLine price={s.priceSom} cost={costOf.get(s.id)} /></td>
                      <td className="r num nowrap">{s.recallMonths ? `через ${monthsText(s.recallMonths)}` : <span className="hint">как в клинике</span>}</td>
                    </tr>
                  )))}
                </Fragment>
                )
              })}
            </tbody>
          </table>
        ) : hiddenFound.length ? <p className="hint">В прайсе не нашли — есть ниже, в справочнике клиники.</p> : (
          <EmptyState title="Ничего не нашлось">
            {query.trim() ? `Нет услуг со словами «${query.trim()}»${group ? ` в разделе «${groupLabel(group)}»` : ''}.` : 'В этом разделе услуг нет.'}{' '}
            <button type="button" className="link" onClick={() => { setQuery(''); setGroup('') }}>Показать все</button>
          </EmptyState>
        ) : hidden.length ? <EmptyState title="В прайсе пока пусто">Включите услуги ниже или добавьте из справочника.</EmptyState>
          : <EmptyState title="Услуг пока нет">Добавьте свои или отметьте типовые в справочнике.</EmptyState>}
        {hidden.length > 0 && (
          <ClinicCatalog services={hiddenFound} total={hidden.length} editable={editable} prices={prices} opened={opened}
            searching={Boolean(query.trim() || group)} onOpen={openService} />
        )}
        {/* Срок по умолчанию — под списком: сверху поиск и разделы, услуги находятся быстрее */}
        <RecallDefault admin={Boolean(me.admin)} kids={me.audience !== 'ADULTS'} />
      </section>
      </section>
      {opened === 'new' && <ServicePanel me={me} onClose={close} />}
      {openedService && <ServicePanel key={openedService.id} me={me} service={openedService} onClose={close} onVariants={openFamily}
        siblings={openedService.variantOf ? services.filter((s) => s.variantOf === openedService.variantOf) : undefined} />}
      {family && <VariantsPanel key={family.base + family.items.map((s) => s.id).join()} {...family} onClose={closeFamily} onService={openService} />}
      {opened === 'catalog' && <CatalogPanel onClose={close} audience={me.audience} />}
      {opened === 'starter' && <StarterPanel admin={Boolean(me.admin)} onClose={close} />}
      {opened === 'photo' && <PricePhotoPanel onClose={close} onSaved={refresh} />}
    </>
  )
}

/** Услуга с вариантами одной строкой: диапазон времени и цен, под названием — варианты. */
function FamilyRow({ row, active, onOpen, onVariant }: {
  row: PriceRow<Service>; active: boolean; onOpen?: () => void; onVariant?: (id: number) => void
}) {
  const minutes = row.variants.map((s) => s.durationMinutes)
  const som = row.variants.map((s) => s.priceSom).filter((p): p is number => p != null && p > 0)
  const range = (list: number[]) => {
    const [low, high] = [Math.min(...list), Math.max(...list)]
    return low === high ? somNumber(low) : `${somNumber(low)}–${somNumber(high)}`
  }
  const warranty = row.first.warrantyMonths
  const same = row.variants.every((s) => s.warrantyMonths === warranty)
  return (
    <tr {...rowOpen(onOpen ?? false, active && 'active')}>
      <td>{onOpen ? <button type="button" className="row-link" onClick={onOpen}>{row.base}</button> : row.base}
        <ul className="service-variants" aria-label={`Варианты: ${row.base}`}>
          {row.variants.map((s) => (
            <li key={s.id}>{onVariant ? <button type="button" className="link" onClick={() => onVariant(s.id)}>{s.variant}</button> : s.variant}
              {priceText(s.priceSom) && <span className="hint num"> {somNumber(s.priceSom!)}</span>}</li>
          ))}
        </ul>
        {warranty != null && same && <span className="hint small service-warranty">🛡 гарантия {termText(warranty)}</span>}</td>
      <td className="r num nowrap">{range(minutes)} мин</td>
      <td className="r num nowrap">{som.length ? `${range(som)} сом` : '—'}</td>
      <td className="r num nowrap">{row.first.recallMonths ? `через ${monthsText(row.first.recallMonths)}` : <span className="hint">как в клинике</span>}</td>
    </tr>
  )
}

/**
 * «Ещё в справочнике клиники»: скрытые услуги (active = false) — не в прайсе, но не удалены: прошлые приёмы
 * и цены на месте. Свёрнуто — прайс сверху остаётся коротким; при поиске и выбранном разделе раскрыто.
 * «Включить» — обратно в прайс одним нажатием.
 */
/**
 * «материалы ≈ 180 сом · остаётся ≈ 85%» под ценой: нормы услуги × средняя цена покупки материалов (оценка, как «≈» в
 * «Расходах на склад»). Нет норм или ни у одного материала нет цены — строки нет.
 *
 * «Свой склад у каждого врача»: у врачей в норме свои материалы — сервер считает себестоимость каждому (его и общие,
 * `doctors`), и строка — от и до: «материалы ≈ 350–420 сом · остаётся ≈ 86–88%», по врачам — в подсказке. Складывать
 * нормы всех врачей нельзя: перчатки двух врачей посчитались бы дважды.
 */
function MarginLine({ price, cost }: { price?: number | null; cost?: Schemas['ServiceSuppliesCost'] }) {
  const doctors = (cost?.doctors ?? []).filter((d) => d.materialsSom != null)
  const values = doctors.length > 0 ? doctors.map((d) => d.materialsSom!) : cost?.materialsSom != null ? [cost.materialsSom] : []
  if (!cost || values.length === 0) return null
  const low = Math.min(...values)
  const high = Math.max(...values)
  const unpriced = doctors.length > 0 ? Math.max(...doctors.map((d) => d.unpriced)) : cost.unpriced
  const pct = (som: number) => Math.round(((price! - som) / price!) * 100)
  const sum = low === high ? somText(low) : `${somNumber(low)}–${somText(high)}`
  const left = !price || price <= 0 ? null : low === high ? `${pct(low)}%` : `${pct(high)}–${pct(low)}%`
  const title = doctors.length > 1 ? doctors.map((d) => `${d.doctorName ?? 'Врач'}: ≈ ${somText(d.materialsSom!)}`).join('\n') : undefined
  return (
    <span className="hint small service-margin" aria-label="Материалы и остаток" title={title}>
      <br />материалы ≈ {sum}{left != null ? ` · остаётся ≈ ${left}` : ''}
      {unpriced > 0 ? ` · без цены: ${unpriced}` : ''}
    </span>
  )
}

function ClinicCatalog({ services, total, editable, prices, opened, searching, onOpen }: {
  services: Service[]; total: number; editable: boolean; prices: boolean; opened: unknown; searching: boolean; onOpen: (id: number) => void
}) {
  const enable = useEnableService()
  const [open, setOpen] = useState(false)
  const [enabled, setEnabled] = useState('')
  const shown = open || (searching && services.length > 0)
  return (
    <section className="clinic-catalog" aria-label="Ещё в справочнике клиники">
      <button type="button" className="group-toggle clinic-catalog-head" aria-expanded={shown} onClick={() => setOpen(!shown)}>
        <span className="group-chev" aria-hidden="true">{shown ? '▾' : '▸'}</span>{' '}
        <span>Ещё в справочнике клиники: <b className="num">{total}</b> <span className="hint">— включить, если делаете</span></span>
      </button>
      {enabled && <p className="tone-ok small" role="status">{`«${enabled}» — снова в прайсе`}</p>}
      {enable.error && <p className="error" role="alert">{Object.values(enable.error.fieldErrors)[0] ?? enable.error.message}</p>}
      {shown && (
        <ul className="clinic-catalog-list">
          {services.map((s) => (
            <li key={s.id} {...rowOpen(editable && (() => onOpen(s.id)), s.id === opened && 'active')}>
              <span className="clinic-catalog-name">
                {editable ? <button type="button" className="row-link" onClick={() => onOpen(s.id)}>{s.name}</button> : s.name}
                <span className="hint"> · {s.durationMinutes} мин{priceText(s.priceSom) ? ` · ${priceText(s.priceSom)}` : ''}</span>
              </span>
              {prices && (
                <button type="button" className="btn small" aria-label={`Включить: ${s.name}`} disabled={enable.isPending}
                  onClick={() => enable.mutate(s, { onSuccess: () => setEnabled(s.name) })}>Включить</button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

/** Новая услуга или правка: название, категория, длительность, цена «от», показывать пациентам. */
function ServicePanel({ me, service: s, siblings, onClose, onVariants }: {
  me: Me; service?: Service; onClose: () => void
  /** Варианты этой же услуги — у варианта: «все варианты» */
  siblings?: Service[]
  onVariants?: (base: string, items: Service[]) => void
}) {
  const close = useClose(onClose)
  const prices = canEditPrices(me)
  const refresh = useRefreshServices()
  const [form, setForm] = useState({
    // Раздел: у услуги — её (выбранный или угаданный сервером); у новой — пусто, пока не выбрали руками
    name: s?.name ?? '', group: (s?.group ?? '') as ServiceGroup | '', duration: String(s?.durationMinutes ?? 30),
    price: s?.priceSom == null ? '' : String(s.priceSom), active: s ? s.active !== false : true,
    recall: s?.recallMonths == null ? '' : String(s.recallMonths), unit: s?.priceUnit ?? '',
    // «Гарантия на работу» в месяцах; пусто — без гарантии
    warranty: s?.warrantyMonths == null ? '' : String(s.warrantyMonths),
  })
  // «За что цена»: свой текст — поле ввода; готовый вариант или пусто — только выбор
  const [customUnit, setCustomUnit] = useState(() => !!s?.priceUnit && !PRICE_UNITS.includes(s.priceUnit))
  const clinicRecall = useClinicRecall() ?? 6
  const [done, setDone] = useState('')
  const { dirty, commit } = useDirty(form)
  // Новая услуга: раздел подбирает сервер по названию (те же правила, что у старых услуг) — можно поменять
  const guessName = useDebounced(s ? '' : form.name.trim())
  const guess = useQuery({
    queryKey: ['service-group-guess', guessName],
    queryFn: () => unwrap(api.GET('/api/service-types/group-guess', { params: { query: { name: guessName } } })),
    enabled: guessName.length >= 3,
    staleTime: Infinity,
  })
  const guessed = guessName.length >= 3 ? guess.data?.group : undefined
  const group: ServiceGroup = form.group || guessed || 'OTHER'
  const client = useQueryClient()
  const durationProblem = durationError(form.duration)
  /**
   * Раздел для сохранения. Новая услуга без выбранного руками раздела: подсказку сервера по названию дожидаемся здесь —
   * иначе быстрое «Добавить» (до ответа или до паузы ввода) уходило с «Прочее», а форма потом показывала угаданный (QA 2026-11-25).
   */
  const groupToSave = async (): Promise<ServiceGroup> => {
    const name = form.name.trim()
    if (s || form.group || name.length < 3) return group
    if (guessName === name && guess.data) return (guess.data.group as ServiceGroup | undefined) ?? 'OTHER'
    const found = await client.fetchQuery({
      queryKey: ['service-group-guess', name],
      queryFn: () => unwrap(api.GET('/api/service-types/group-guess', { params: { query: { name } } })),
      staleTime: Infinity,
    }).catch(() => undefined)
    return (found?.group as ServiceGroup | undefined) ?? 'OTHER'
  }
  const save = useMutation<Service, ApiError>({
    mutationFn: async () => {
      const chosen = await groupToSave()
      // Форма показывает тот же раздел, что ушёл на сервер
      if (!s && !form.group && chosen !== 'OTHER') setForm((f) => (f.group ? f : { ...f, group: chosen }))
      const body = {
        // Старую категорию (свободный текст) не шлём — сервер её сохранит как была
        name: form.name, group: chosen, durationMinutes: Number(form.duration), active: form.active,
        priceSom: form.price === '' ? undefined : Number(form.price),
        // Пусто — срок клиники: поле не шлём, сервер ставит null
        recallMonths: form.recall === '' ? undefined : Number(form.recall),
        // Не указано — поле не шлём (сервер не трогает); было и убрали — пустая строка, сервер уберёт
        priceUnit: form.unit.trim() || (s?.priceUnit ? '' : undefined),
        // Срок гарантии: не было и не выбрали — поле не шлём (сервер не трогает); был и убрали — 0, сервер уберёт.
        // Уже выданные гарантии не меняются: их срок — снимок на день работы
        warrantyMonths: form.warranty === '' ? (s?.warrantyMonths ? 0 : undefined) : Number(form.warranty),
      }
      return unwrap(s
        ? api.PUT('/api/service-types/{id}', { params: { path: { id: s.id } }, body })
        : api.POST('/api/service-types', { body }))
    },
    onSuccess: () => {
      commit()
      refresh()
      // Новая услуга добавлена — карточка закрывается, услуга уже в списке
      if (!s) onClose()
    },
  })
  const remove = useMutation<Schemas['ServiceTypeControllerDeleted'], ApiError>({
    mutationFn: () => unwrap(api.DELETE('/api/service-types/{id}', { params: { path: { id: s!.id } } })),
    onSuccess: (r) => {
      refresh()
      if (r.deleted) onClose()
      else setDone('Услуга есть в записях — её убрали из прайса в «Ещё в справочнике клиники»')
    },
  })
  const error = (key: string) => save.error?.fieldErrors[key]
  const set = (key: 'name' | 'group' | 'duration' | 'price' | 'recall' | 'unit' | 'warranty') => (e: { target: { value: string } }) => {
    setDone('')
    save.reset()
    setForm({ ...form, [key]: e.target.value })
  }
  const submit = (e: FormEvent) => {
    e.preventDefault()
    setDone('')
    if (durationProblem) return
    save.mutate()
  }

  return (
    <aside className="panel" aria-label={s ? 'Услуга' : 'Новая услуга'}>
      <header className="panel-head">
        <h2>{s ? s.name : 'Новая услуга'}</h2>
        <button type="button" className="btn ghost" aria-label="Закрыть" onClick={close}>✕</button>
      </header>
      <form className="form" onSubmit={submit}>
        {!prices && <p className="hint" role="note">{PRICES_BY_HEAD}. Здесь — материалы и памятка услуги.</p>}
        <fieldset className="form" disabled={!prices}>
        <label className="field"><span>Название</span>
          <input value={form.name} required maxLength={100} readOnly={s?.variantOf != null} autoFocus={!s} placeholder="Например: Лечение кариеса" onChange={set('name')} />
        </label>
        {prices && s && onVariants && (s.variantOf != null ? (
          <p className="hint small">Это вариант «{s.variant}» услуги «{s.variantOf}».{' '}
            <button type="button" className="link" onClick={() => onVariants(s.variantOf!, siblings?.length ? siblings : [s])}>Все варианты и цены</button></p>
        ) : (
          <p className="hint small">Цена зависит от сложности или количества?{' '}
            <button type="button" className="link" onClick={() => onVariants(s.name, [s])}>Сделать варианты</button></p>
        ))}
        {error('name') && <p className="error">{error('name')}</p>}
        <div className="field"><span>Раздел</span>
          <Select aria-label="Раздел" value={group} onChange={set('group')}>
            {SERVICE_GROUPS.map(([code, label]) => <option key={code} value={code}>{label}</option>)}
          </Select>
          {!s && !form.group && guessed && <span className="hint small">Подобрали по названию — можно поменять</span>}
        </div>
        {error('group') && <p className="error">{error('group')}</p>}
        <div className="row">
          <label className="field"><span>Длительность, мин</span>
            <input type="number" min={15} max={240} step={5} required value={form.duration} aria-invalid={durationProblem ? true : undefined}
              onChange={set('duration')} onInvalid={(e) => e.currentTarget.setCustomValidity(durationProblem ?? '')}
              onInput={(e) => e.currentTarget.setCustomValidity('')} />
          </label>
          <label className="field"><span>Цена «от», сом</span>
            <input type="number" min={0} inputMode="numeric" placeholder="Не показывать" value={form.price} onChange={set('price')} />
          </label>
        </div>
        {durationProblem ? <p className="error" role="alert">{durationProblem}</p>
          : (error('durationMinutes') || error('priceSom')) && <p className="error">{error('durationMinutes') ?? error('priceSom')}</p>}
        <div className="field"><span>За что цена</span>
          <Select aria-label="За что цена" value={customUnit ? 'custom' : form.unit}
            onChange={(e) => {
              setDone('')
              save.reset()
              const v = e.target.value
              setCustomUnit(v === 'custom')
              setForm({ ...form, unit: v === 'custom' ? (PRICE_UNITS.includes(form.unit) ? '' : form.unit) : v })
            }}>
            <option value="">Не указано</option>
            {PRICE_UNITS.map((u) => <option key={u} value={u}>{u}</option>)}
            <option value="custom">Свой текст…</option>
          </Select>
          {customUnit && <input aria-label="Свой текст: за что цена" value={form.unit} maxLength={40} placeholder="Например: за один сегмент" onChange={set('unit')} />}
          <span className="hint small">Например, пациент увидит: «от 1 500 сом · {form.unit.trim() || 'за один зуб'}»</span>
          {/^за (один |1 )?канал\.?$/i.test(form.unit.trim()) && (
            <span className="hint small">В плане лечения: цена × число каналов зуба (17 — 3 канала: 3 × цена). Каналы врач поменяет в плане.</span>
          )}
        </div>
        {error('priceUnit') && <p className="error">{error('priceUnit')}</p>}
        <div className="field"><span>Профосмотр через</span>
          <Select aria-label="Профосмотр через" value={form.recall} onChange={set('recall')}>
            <option value="">{`Как в клинике (${monthsText(clinicRecall)})`}</option>
            {recallChoices(s?.recallMonths).map((m) => <option key={m} value={m}>{monthsText(m)}</option>)}
          </Select>
          <span className="hint small">Через сколько месяцев после этой услуги позвать пациента снова</span>
        </div>
        {error('recallMonths') && <p className="error">{error('recallMonths')}</p>}
        <div className="field"><span>Гарантия на работу</span>
          <Select aria-label="Гарантия на работу" value={form.warranty} onChange={set('warranty')}>
            <option value="">Без гарантии</option>
            {termChoices(s?.warrantyMonths).map((m) => <option key={m} value={m}>{termText(m)}</option>)}
          </Select>
          <span className="hint small">Приём с этой услугой отметили «Состоялся» — пациенту сама выдаётся гарантия на этот срок: её видно в карточке пациента и в его кабинете</span>
        </div>
        {error('warrantyMonths') && <p className="error">{error('warrantyMonths')}</p>}
        {s && (
          <div className="field price-toggle">
            <label className="check"><input type="checkbox" checked={form.active} onChange={(e) => { setDone(''); save.reset(); setForm({ ...form, active: e.target.checked }) }} /> Показывать в прайсе</label>
            {/* Что значит галочка — серым под ней (просьба владельца 2026-11-13: «„В прайсе“ — непонятно») */}
            <span className="hint small">{form.active
              ? 'Пациенты видят услугу при записи, сотрудники — в записи, плане и оплате. Выключите, если услугу больше не делаете.'
              : 'Скрыта: при записи не предлагается, лежит в справочнике клиники; прошлые приёмы на месте.'}</span>
          </div>
        )}
        </fieldset>
        {done && <p className="tone-ok" role="status">{done}</p>}
        {prices && <SaveBar dirty={dirty} saving={save.isPending} saved={save.isSuccess} label={s ? 'Сохранить' : 'Добавить'} savedText="Услуга сохранена"
          error={save.error && (['name', 'group', 'durationMinutes', 'priceSom', 'priceUnit', 'recallMonths', 'warrantyMonths'].map((k) => error(k)).find(Boolean) ?? save.error.message)} />}
      </form>
      {s && <ServiceSupplies serviceId={s.id} />}
      {s && <ServiceMemo serviceId={s.id} />}
      {s && me.admin && <MergeService service={s} onMerged={onClose} />}
      {s && me.admin && (
        <div className="danger-zone">
          <button type="button" className="btn danger" disabled={remove.isPending}
            onClick={() => void ask(`Удалить услугу «${s.name}»?`).then((ok) => ok && remove.mutate())}>Удалить услугу</button>
          {remove.error && <p className="error" role="alert">{remove.error.message}</p>}
        </div>
      )}
    </aside>
  )
}

/**
 * «Объединить с…» (руководитель): лишняя услуга-дубль сливается с основной — приёмы, план лечения,
 * «врач оказывает», материалы и памятка переходят на основную, лишняя исчезает из прайса. Цена и
 * длительность — основной; суммы прошлых приёмов хранятся в самих приёмах. Отменить нельзя — поэтому
 * сначала выбор, потом подтверждение. Основная — только из показываемых пациентам (скрытую сервер не примет).
 */
function MergeService({ service: s, onMerged }: { service: Service; onMerged: () => void }) {
  const client = useQueryClient()
  const refresh = useRefreshServices()
  const all = useQuery({ queryKey: ['service-types'], queryFn: () => unwrap(api.GET('/api/service-types')) })
  const [open, setOpen] = useState(false)
  const [into, setInto] = useState('')
  const choices = (all.data ?? []).filter((x) => x.id !== s.id && x.active !== false)
  const target = choices.find((x) => String(x.id) === into)
  const merge = useMutation<Service, ApiError, number>({
    mutationFn: (intoId) => unwrap(api.POST('/api/service-types/{id}/merge/{intoId}', { params: { path: { id: s.id, intoId } } })),
    onSuccess: () => {
      refresh()
      // Приёмы, план лечения и отчёты показывают название услуги — теперь основной
      for (const key of ['appointments', 'plan', 'patient-card', 'service-popular', 'doctors-admin', 'report', 'revenue']) {
        void client.invalidateQueries({ queryKey: [key] })
      }
      onMerged()
    },
  })
  const confirm = () => {
    if (!target) return
    void ask(`Все приёмы и записи «${s.name}» перейдут на «${target.name}», «${s.name}» исчезнет из прайса. Отменить нельзя.`,
      { ok: 'Объединить', danger: true }).then((ok) => ok && merge.mutate(target.id))
  }
  if (!open) {
    return (
      <div className="merge-zone">
        <button type="button" className="btn" disabled={!choices.length} onClick={() => setOpen(true)}>Объединить с…</button>
        <p className="hint small">Дубль другой услуги? Его приёмы перейдут на основную, а он исчезнет из прайса.</p>
      </div>
    )
  }
  return (
    <div className="merge-zone" role="group" aria-label="Объединить с другой услугой">
      <div className="field"><span>{`Основная услуга — на неё перейдёт «${s.name}»`}</span>
        <Select aria-label="Основная услуга" value={into} onChange={(e) => { merge.reset(); setInto(e.target.value) }}>
          <option value="" disabled>Выберите услугу</option>
          {groupServices(choices).map(({ group: g, items }) => (
            <optgroup key={g} label={groupLabel(g)}>
              {items.map((x) => <option key={x.id} value={x.id}>{x.name}{priceText(x.priceSom) ? ` · ${priceText(x.priceSom)}` : ''}</option>)}
            </optgroup>
          ))}
        </Select>
      </div>
      <span className="actions">
        <button type="button" className="btn" disabled={!target || merge.isPending} onClick={confirm}>Объединить</button>
        <button type="button" className="btn ghost" onClick={() => { setOpen(false); setInto(''); merge.reset() }}>Отмена</button>
      </span>
      {merge.error && <p className="error" role="alert">{Object.values(merge.error.fieldErrors)[0] ?? merge.error.message}</p>}
    </div>
  )
}

/**
 * «Профосмотр по умолчанию»: через сколько месяцев звать после приёма без услуги или услуги без
 * своего срока. Меняет админ (сервер ответит 403 остальным) — остальным только текст.
 */
function RecallDefault({ admin, kids }: { admin: boolean; kids: boolean }) {
  const client = useQueryClient()
  const terms = useClinicRecalls()
  const months = terms?.all
  const save = useMutation<Schemas['ClinicControllerRecallMonths'], ApiError, { recallMonths: number; kidsRecallMonths?: number }>({
    mutationFn: (body) => unwrap(api.PUT('/api/clinic/recall-months', { body })),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['clinic'] })
      void client.invalidateQueries({ queryKey: ['recall'] })
      void client.invalidateQueries({ queryKey: ['comebacks'] })
    },
  })
  if (months == null) return null
  return (
    <div className="recall-default" aria-label="Профосмотр по умолчанию">
      {admin ? (
        <label className="field inline"><span>Профосмотр по умолчанию: через</span>
          <Select aria-label="Профосмотр по умолчанию" value={String(months)} disabled={save.isPending}
            onChange={(e) => save.mutate({ recallMonths: Number(e.target.value) })}>
            {recallChoices(months).map((m) => <option key={m} value={m}>{monthsText(m)}</option>)}
          </Select>
        </label>
      ) : <p>Профосмотр по умолчанию: через {monthsText(months)}</p>}
      {/* Детям до 18 (V311 бэкенда) — в детской и смешанной клинике: чаще, 3–6 месяцев */}
      {kids && terms && (admin ? (
        <label className="field inline"><span>Детям до 18 лет: через</span>
          <Select aria-label="Профосмотр детям" value={String(terms.kids)} disabled={save.isPending}
            onChange={(e) => save.mutate({ recallMonths: months, kidsRecallMonths: Number(e.target.value) })}>
            {KIDS_RECALL.map((m) => <option key={m} value={m}>{monthsText(m)}</option>)}
          </Select>
        </label>
      ) : <p>Детям до 18 лет: через {monthsText(terms.kids)}</p>)}
      <p className="hint small">Для приёмов без услуги и услуг без своего срока. Свой срок — в карточке услуги.</p>
      {save.isSuccess && <p className="tone-ok small" role="status">Срок сохранён</p>}
      {save.error && <p className="error" role="alert">{Object.values(save.error.fieldErrors)[0] ?? save.error.message}</p>}
    </div>
  )
}

/**
 * «Справочник услуг»: типовые услуги по разделам, у каждой — один переключатель «в прайсе» (2026-12-13,
 * владелец: «включить и галочка путает — просто включить или выключить»). Включили — услуга сразу в прайсе
 * с ценой «от» по Бишкеку и длительностью справочника; их можно тут же поправить в строке (сохраняется,
 * когда ушли из поля). Выключили — скрыта (active = false), записи и история на месте. Своя скрытая
 * услуга с тем же названием не задваивается — включается она (проверяет и сервер).
 */
function CatalogPanel({ onClose, audience }: { onClose: () => void; audience?: Me['audience'] }) {
  useClose(onClose)
  const refresh = useRefreshServices()
  const sections = useQuery({ queryKey: ['service-catalog'], queryFn: () => unwrap(api.GET('/api/service-types/catalog')) })
  const own = useQuery({ queryKey: ['service-types'], queryFn: () => unwrap(api.GET('/api/service-types')) })
  const [done, setDone] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const ownByName = new Map((own.data ?? []).map((s) => [nameKey(s.name), s]))

  const put = (s: Service, change: Partial<Pick<Service, 'active' | 'priceSom' | 'durationMinutes'>>) => unwrap(api.PUT('/api/service-types/{id}', {
    params: { path: { id: s.id } },
    body: {
      name: s.name, group: s.group, recallMonths: s.recallMonths ?? undefined,
      active: change.active ?? s.active !== false,
      priceSom: ('priceSom' in change ? change.priceSom : s.priceSom) ?? undefined,
      durationMinutes: change.durationMinutes ?? s.durationMinutes,
    },
  }))
  const run = async (name: string, job: () => Promise<unknown>, ok: string) => {
    setBusy(name)
    setError('')
    setDone('')
    try {
      await job()
      setDone(ok)
      refresh()
    } catch (e) {
      setError(e instanceof ApiError ? Object.values(e.fieldErrors)[0] ?? e.message : 'Нет связи с сервером')
    } finally {
      setBusy(null)
    }
  }
  const turn = (name: string, on: boolean, mine: Service | undefined, typical?: number | null, minutes?: number) => {
    if (mine) void run(name, () => put(mine, { active: on }), on ? `«${name}» — в прайсе` : `«${name}» — убрана из прайса`)
    else if (on) {
      void run(name, () => unwrap(api.POST('/api/service-types/catalog', {
        body: { items: [{ name, priceSom: typical ?? undefined, durationMinutes: minutes == null ? undefined : Math.min(240, minutes) }] },
      })), `«${name}» — в прайсе`)
    }
  }

  return (
    <aside className="panel" aria-label="Справочник услуг">
      <header className="panel-head">
        <div>
          <h2>Справочник услуг</h2>
          <span className="hint">Включите, что делаете, — услуга сразу в прайсе. Цену «от» и время подставили обычные, поправьте под себя.</span>
        </div>
        <button type="button" className="btn ghost" aria-label="Закрыть" onClick={onClose}>✕</button>
      </header>
      {(sections.isPending || own.isPending) && <Loading />}
      {sections.error && <p className="error">{sections.error.message}</p>}
      {/* Взрослая клиника (V310 бэкенда) — без раздела «Детская стоматология»; детская — он первым */}
      {own.data && sections.data?.filter((sec) => audience !== 'ADULTS' || sec.category !== 'Детская стоматология')
        .sort((a, b) => (audience === 'KIDS' ? Number(b.category === 'Детская стоматология') - Number(a.category === 'Детская стоматология') : 0))
        .map((sec) => {
        const on = (sec.items ?? []).filter((i) => ownByName.get(nameKey(i.name!))?.active !== false && (i.added || ownByName.has(nameKey(i.name!)))).length
        return (
          <details key={sec.category} className="catalog-section">
            <summary>{sec.category} <span className="hint">· в прайсе {on} из {(sec.items ?? []).length}</span></summary>
            {(sec.items ?? []).map((item) => {
              const name = item.name!
              const mine = ownByName.get(nameKey(name)) ?? (item.hiddenId == null ? undefined : own.data.find((x) => x.id === item.hiddenId))
              // «Есть» под другим названием (у клиники «Удаление зуба», в справочнике «… простое») — переключать нечего
              const other = item.added && !mine
              const inPrice = other || (mine != null && mine.active !== false)
              return (
                <div key={name} className={inPrice ? 'catalog-row is-on' : 'catalog-row'}>
                  <span className="catalog-text">
                    <span className="catalog-name">{name}</span>
                    {!mine && <span className="hint">{other ? 'Уже есть в прайсе' : `${Math.min(240, item.durationMinutes ?? 0)} мин${item.typicalPriceSom ? ` · от ${somText(item.typicalPriceSom)}` : ''}`}</span>}
                    {mine && !inPrice && <span className="hint">Не в прайсе</span>}
                  </span>
                  {!other && (
                    <input type="checkbox" role="switch" className="switch catalog-act" aria-label={`В прайсе: ${name}`} checked={inPrice}
                      disabled={busy != null} onChange={(e) => turn(name, e.target.checked, mine, item.typicalPriceSom, item.durationMinutes)} />
                  )}
                  {mine && inPrice && (
                    <CatalogFields key={`${mine.id}-${mine.priceSom}-${mine.durationMinutes}`} service={mine} disabled={busy != null}
                      onSave={(change) => run(name, () => put(mine, change), `«${name}» — сохранено`)} />
                  )}
                </div>
              )
            })}
          </details>
        )
      })}
      {error && <p className="error" role="alert">{error}</p>}
      {done && <p className="tone-ok" role="status">{done}</p>}
    </aside>
  )
}

/** Цена «от» и время включённой услуги — прямо в строке справочника; сохраняем, когда ушли из поля. */
function CatalogFields({ service, disabled, onSave }: {
  service: Service
  disabled: boolean
  onSave: (change: { priceSom?: number; durationMinutes?: number }) => void
}) {
  const [price, setPrice] = useState(service.priceSom == null ? '' : String(service.priceSom))
  const [minutes, setMinutes] = useState(String(service.durationMinutes))
  const savePrice = () => {
    // Пустое поле — без цены: ключ priceSom есть, значение undefined (put так и поймёт)
    const next = price.trim() === '' ? undefined : Number(price)
    if (next !== service.priceSom) onSave({ priceSom: next })
  }
  const saveMinutes = () => {
    const next = Number(minutes)
    if (minutes.trim() !== '' && next !== service.durationMinutes) onSave({ durationMinutes: next })
  }
  const enter = (e: KeyboardEvent<HTMLInputElement>) => { if (e.key === 'Enter') e.currentTarget.blur() }
  return (
    <div className="catalog-fields">
      <label className="catalog-price">
        <span className="hint">Цена от</span>
        <input type="number" min={0} inputMode="numeric" placeholder="0" aria-label={`Цена: ${service.name}`} disabled={disabled}
          value={price} onChange={(e) => setPrice(e.target.value)} onBlur={savePrice} onKeyDown={enter} />
        <span className="hint">сом</span>
      </label>
      <label className="catalog-price">
        <span className="hint">Время</span>
        <input type="number" min={15} max={240} step={5} inputMode="numeric" aria-label={`Время, минут: ${service.name}`} disabled={disabled}
          value={minutes} onChange={(e) => setMinutes(e.target.value)} onBlur={saveMinutes} onKeyDown={enter} />
        <span className="hint">мин</span>
      </label>
    </div>
  )
}

/** Название без регистра и лишних пробелов — как сервер сверяет «уже есть» (ServiceCatalog.key). */
function nameKey(name: string | undefined): string {
  return (name ?? '').trim().replace(/\s+/g, ' ').toLowerCase()
}
