import { useMutation, useQuery } from '@tanstack/react-query'
import { lazy, Suspense, useState } from 'react'

import { api, unwrap, type ApiError, type Schemas } from '../api/client'
import { Loading } from '../layout/Loading'
import { EmptyState } from '../layout/EmptyState'
import { amenityFlags, CATALOG_FLAGS, catalogRows, doctorLanguages, hasFlag, kmText, LANG_LABELS, ONE_IS_ENOUGH, PRICE_CHIPS, useCatalogFlags, type CatalogEntry, type CatalogFlag } from '../lib/catalogFilter'
import { promoDetails } from '../lib/catalogPromo'
import { useNearMe } from '../lib/nearMe'
import { VERIFIED_TEXTS } from '../lib/verified'
import { VerifiedBadge } from '../lib/VerifiedBadge'
import { ClinicFilters } from '../lib/ClinicFilters'
import { SEARCH_FROM, useClinicFilter, withCity } from '../lib/clinicSearch'
import { searchClinic } from '../lib/serviceSearch'
import { LineIcon } from '../layout/LineIcon'
import { haptic, openLink } from '../lib/telegram'
import { addDays, dateOf, somNumber, timeOf, todayIn } from '../lib/time'
import { initials, priceText, type Lang, type T } from './i18n'
import { ToothacheTips } from '../lib/ToothacheTips'
import { nearestPerClinic } from '../lib/freeToday'
import { PaHead, PaRow } from './app/ui'
import { ClinicAbout } from './ClinicAbout'

// Карта (Leaflet и файл городов) — своим куском, только когда её открыли
const PlacesMap = lazy(() => import('../site/map/PlacesMap'))

type Choice = Schemas['ClinicLinksChoice']
type Catalog = Schemas['DirectoryControllerClinic']
type Window = Schemas['FreeTodayWindow']

/** Готовый выбор для мастера записи: окно «Свободно сегодня» — сразу шаг «Контакты». */
export type FindPreset = { serviceId: number; doctorId: number; date: string; time: string }

/** Клиника поиска: выбор пациента (id — для PUT /api/patient/clinic) и её карточка каталога (услуги, цены, признаки). */
type Found = Choice & { catalog?: Catalog }

export type FindActions = {
  /** выбрать клинику на сервере и открыть запись в ней — с готовым временем или с первого шага */
  open: (clinicId: number, preset?: FindPreset) => Promise<void>
  /** «💬 Второе мнение / сравнить цены» (п. 8); нет — кнопки нет */
  opinion?: () => void
  errorText: (e: unknown) => string
}

/** «/c/abc123» → «abc123»: страница клиники в каталоге — по ней карточка каталога находит выбор пациента. */
const codeOf = (pageUrl?: string | null) => pageUrl?.replace(/^\/c\//, '') ?? ''

/**
 * «🔎 Найти врача» в Mini App пациента (бэклог 2026-11-30, этап 2а, п. 6) — как каталог сайта /clinics, но запись
 * внутри Telegram: сверху «Болит зуб? Свободно сегодня» (GET /web/free-today), ниже поиск по клинике, врачу, адресу
 * и услуге с ценой «от», фильтры «Открыто сейчас», «Работают в выходные», «Детский врач», «до N сом» и город.
 * Нажали окно или «Записаться» у клиники — клиника выбирается на сервере (PUT /api/patient/clinic: дальше и бот, и
 * запись — в ней) и открывается мастер записи; у окна — уже с услугой, врачом и временем. Каталог не загрузился —
 * просто список клиник, как раньше: записаться можно всё равно. Ничего не хранит: город помнит clinicSearch (не ПД).
 */
export function FindScreen({ t, lang, me, actions }: { t: T; lang: Lang; me: Schemas['BookingViewsMe']; actions: FindActions }) {
  const asked = me.clinicChoices?.length ? me.clinicChoices : null
  const [aboutId, setAboutId] = useState<number | null>(null)
  const [onMap, setOnMap] = useState(false)
  const list = useQuery({ queryKey: ['patient-clinics'], queryFn: () => unwrap(api.GET('/api/patient/clinics')), enabled: !asked })
  const catalog = useQuery({ queryKey: ['web-clinics'], queryFn: () => unwrap(api.GET('/web/clinics')), staleTime: 60_000 })
  const choices = asked ?? list.data ?? []
  const byCode = new Map((catalog.data ?? []).map((c) => [codeOf(c.pageUrl), c]))
  const clinics: Found[] = choices.map((c) => ({ ...c, catalog: c.code ? byCode.get(c.code) : undefined }))
  const base = (c: Found) => [c.name, c.address, c.city, ...(c.catalog?.doctors ?? []).map((d) => d.fullName)]
  const withServices = clinics.some((c) => c.catalog?.services?.length)
  const filter = useClinicFilter(clinics, base, {
    searchFrom: withServices ? 2 : SEARCH_FROM,
    matches: (c, q) => searchClinic(base(c), c.catalog?.services, q).match,
  })
  const { flags, toggle, max, setMax, reset } = useCatalogFlags()
  const query = filter.showSearch ? filter.query : ''
  const entryOf = (c: Found): CatalogEntry => ({ base: base(c), services: c.catalog?.services, openNow: c.catalog?.openNow,
    weekends: c.catalog?.weekends, kids: c.catalog?.kids, languages: doctorLanguages(c.catalog?.doctors),
    promo: Boolean(c.catalog?.promos?.length), verified: c.catalog?.verified, installments: c.catalog?.installments,
    ...amenityFlags(c.catalog?.amenities),
    point: c.catalog?.lat != null && c.catalog?.lon != null ? { lat: c.catalog.lat, lon: c.catalog.lon } : null })
  // «📍 Рядом со мной» (V285): геопозиция Telegram — только в памяти экрана, расстояние считаем здесь
  const near = useNearMe()
  const { rows, byService } = catalogRows(filter.shown, entryOf, query, flags, max, near.point)
  const open = useMutation<void, ApiError, { clinicId: number; preset?: FindPreset }>({
    mutationFn: ({ clinicId, preset }) => actions.open(clinicId, preset),
    onSuccess: () => haptic('success'),
    onError: () => haptic('error'),
  })
  // Чип — только если хоть одна клиника под него подходит (или он уже включён)
  // — как на сайте: «Открыто сейчас» и подобные — от двух клиник, «Кыргызча» и «Акции» — когда есть хоть у одной
  const labels: Partial<Record<CatalogFlag, string>> = { open: t('openNow'), weekend: t('weekends'), kids: t('kids'), ky: t('kyrgyz'), ...LANG_LABELS,
    promo: t('promos'), verified: VERIFIED_TEXTS[lang].filter, installments: t('installments'), anesthesia: t('anesthesiaFilter'),
    ct: t('ctFilter'), kidsZone: t('kidsZoneFilter') }
  const entries = clinics.map(entryOf)
  const flagChips = CATALOG_FLAGS.filter((f) => labels[f])
    .filter((f) => flags.has(f) || ((ONE_IS_ENOUGH.has(f) || clinics.length > 1) && entries.some((e) => hasFlag(e, f))))
    .map((f) => [f, labels[f]!] as const)
  const priceChips = [...new Set([...PRICE_CHIPS, ...(max ? [max] : [])])].sort((a, b) => a - b)
  const resetAll = () => {
    filter.setQuery('')
    filter.setCity('')
    reset()
    near.off()
  }
  const withPoints = entries.some((e) => e.point)
  const isCurrent = (c: Found) => Boolean(c.code && c.code === me.clinic?.code)
  /** Карточка клиники — одна и та же в списке и на карте */
  const card = ({ c, hits, km }: (typeof rows)[number]) => {
    const current = isCurrent(c)
    const doctors = c.catalog?.doctors ?? []
    return (
      <>
        <h2>{c.name}</h2>
        {current && <p className="hint find-here"><LineIcon name="check" size={16} />{t('findHere')}</p>}
        {(c.catalog?.openNow || c.catalog?.kids || c.catalog?.promos?.length || c.catalog?.verified || c.catalog?.installments) && (
          <p className="find-badges">
            {c.catalog.verified && <VerifiedBadge lang={lang} className="find-badge verified" />}
            {c.catalog.promos?.length ? <span className="find-badge promo">{t('promoBadge')}</span> : null}
            {c.catalog.openNow && <span className="find-badge ok">{t('openNow')}</span>}
            {c.catalog.kids && <span className="find-badge">{t('kids')}</span>}
            {c.catalog.installments && <span className="find-badge">{t('installments')}</span>}
          </p>
        )}
        {c.catalog?.promos?.slice(0, 1).map((p) => (
          <p key={p.code} className="find-promo"><strong><LineIcon name="gift" size={16} />{p.title}</strong><span>{promoDetails(p, lang)}</span></p>
        ))}
        {hits.length > 0 && (
          <ul className="find-hits">
            {hits.slice(0, 2).map((s) => (
              <li key={s.name}><span>{s.name}</span>
                <strong className="num">{s.priceSom != null ? priceText(lang, s.priceSom) : <span className="hint">{t('noPrice')}</span>}</strong></li>
            ))}
          </ul>
        )}
        {(c.address || c.city || km != null) && <p className="hint find-where"><LineIcon name="pin" size={16} /><span>{withCity(c.address, c.city)}
          {km != null && <>{c.address || c.city ? ' · ' : ''}<strong className="num find-km">{t('away', { km: kmText(km) })}</strong></>}
          {c.address && <> · <button type="button" className="link" onClick={() => openLink(`https://2gis.kg/search/${encodeURIComponent(withCity(c.address, c.city))}`)}>{t('route')}</button></>}</span></p>}
        {doctors.length > 0 && (
          <p className="find-doctors">
            <span className="find-faces" aria-hidden="true">
              {doctors.slice(0, 3).map((d) => (d.photoUrl
                ? <img key={d.fullName} src={d.photoUrl} alt="" width={28} height={28} />
                : <span key={d.fullName}>{initials(d.fullName).charAt(0)}</span>))}
            </span>
            <span className="hint">{doctors.slice(0, 2).map((d) => d.fullName).join(', ')}{doctors.length > 2 ? ` ${t('doctorsMore', { n: doctors.length - 2 })}` : ''}</span>
          </p>
        )}
        <div className="find-actions">
          {/* Запись на своём сайте клиники (V439): «Записаться» открывает её сайт, в Tish не записываем */}
          {c.catalog?.ownBookingUrl && !current
            ? <button type="button" className="btn primary" aria-label={`${t('findBookSite')}: ${c.name}`}
                onClick={() => openLink(c.catalog!.ownBookingUrl!)}><LineIcon name="external" size={18} />{t('findBookSite')}</button>
            : <button type="button" className="btn primary" disabled={open.isPending}
                aria-label={`${t('findBook')}: ${c.name}`} onClick={() => open.mutate({ clinicId: c.id })}>{t('findBook')}</button>}
          {c.code && (
            <button type="button" className="btn find-about" aria-expanded={aboutId === c.id}
              onClick={() => setAboutId(aboutId === c.id ? null : c.id)}>
              {aboutId === c.id ? t('findAboutHide') : t('findAbout')}
            </button>
          )}
        </div>
        {c.code && aboutId === c.id && <ClinicAbout code={c.code} lang={lang} t={t} />}
      </>
    )
  }
  const loading = (list.isFetching && !choices.length) || catalog.isPending
  return (
    <section className="screen pa-page find">
      <PaHead title={t('findTitle')} sub={t('findSub')} />
      <FreeToday t={t} lang={lang} city={filter.city} clinics={clinics} busy={open.isPending}
        onBook={(clinicId, preset) => open.mutate({ clinicId, preset })} />
      {actions.opinion && (
        <PaRow icon="chat" tone="care" title={t('opEntry')} hint={t('opEntryHint')} onClick={actions.opinion} />
      )}
      {open.error && <p className="error" role="alert">{actions.errorText(open.error)}</p>}
      {list.error && <p className="error">{actions.errorText(list.error)}</p>}
      {loading ? <Loading text={t('loading')} offlineText={t('offlineWait')} /> : (
        <>
          <ClinicFilters filter={filter} lang={lang} texts={{ search: t('findSearch'), cities: t('cities'), allCities: t('allCities') }} />
          {(flagChips.length > 0 || byService || withPoints) && (
            <div className="find-chips">
              {(flagChips.length > 0 || withPoints) && (
                <div className="city-chips" role="group" aria-label={t('filters')}>
                  {withPoints && <button type="button" onClick={() => setOnMap(true)}>{t('onMap')}</button>}
                  {withPoints && (
                    <button type="button" aria-pressed={near.state.status === 'on'} aria-busy={near.state.status === 'asking'}
                      onClick={() => void near.toggle()}>{near.state.status === 'asking' ? t('nearAsking') : t('nearMe')}</button>
                  )}
                  {flagChips.map(([f, label]) => (
                    <button key={f} type="button" aria-pressed={flags.has(f)} onClick={() => toggle(f)}>{label}</button>
                  ))}
                </div>
              )}
              {byService && (
                <div className="city-chips" role="group" aria-label={t('price')}>
                  <button type="button" aria-pressed={!max} onClick={() => setMax(null)}>{t('anyPrice')}</button>
                  {priceChips.map((n) => (
                    <button key={n} type="button" aria-pressed={max === n} onClick={() => setMax(max === n ? null : n)}>{t('upTo', { n: somNumber(n) })}</button>
                  ))}
                </div>
              )}
            </div>
          )}
          {near.state.status === 'denied' && <p className="hint" role="status">{t('nearDenied')}</p>}
          {near.state.status === 'on' && <p className="hint" role="status">{t('nearHint')}</p>}
          {/* Клиник нет совсем (бэклог 2026-12-14, п. 5): не пустота под «Вторым мнением», а что это значит и что делать */}
          {!choices.length && !list.error && (
            <EmptyState title={t('clinicsEmpty')}>{t('clinicsEmptyHint')}</EmptyState>
          )}
          {choices.length > 0 && !rows.length && (
            <div className="empty-filter">
              <p className="hint">{query.trim() ? t('clinicsNone') : t('clinicsNoneFilters')}</p>
              <button type="button" className="btn" onClick={resetAll}>{t('clinicsAll')}</button>
            </div>
          )}
          {onMap && (
            <Suspense fallback={<Loading text={t('loading')} />}>
              <PlacesMap lang={lang} me={near.point} locating={near.state.status === 'asking'} denied={near.state.status === 'denied'} onLocate={() => void near.toggle()} onList={() => setOnMap(false)}
                spots={rows.flatMap((row) => {
                  const { point } = entryOf(row.c)
                  return point ? [{ ...point, key: String(row.c.id), tone: 'tish' as const, name: row.c.name ?? '', address: withCity(row.c.address, row.c.city) ?? '', card: <div className="find-card">{card(row)}</div> }] : []
                })} />
            </Suspense>
          )}
          <ul className="find-list">
            {rows.map((row) => <li key={row.c.id} className={isCurrent(row.c) ? 'find-card current' : 'find-card'}>{card(row)}</li>)}
          </ul>
        </>
      )}
    </section>
  )
}

/**
 * «Болит зуб? Свободно сегодня» в Mini App: те же окна, что на сайте (до 12, по два на клинику), но кнопка — запись
 * здесь же. Окно клиники, которой нет в списке пациента (каталог успел поменяться), не показываем: выбрать её нельзя.
 * Пусто, не загрузилось или грузится — блока нет.
 */
function FreeToday({ t, lang, city, clinics, busy, onBook }: {
  t: T; lang: Lang; city: string; clinics: Found[]; busy: boolean; onBook: (clinicId: number, preset: FindPreset) => void
}) {
  const free = useQuery({
    queryKey: ['free-today', city],
    queryFn: () => unwrap(api.GET('/web/free-today', { params: { query: city ? { city } : {} } })),
    staleTime: 60_000,
  })
  const idOf = new Map(clinics.filter((c) => c.code).map((c) => [c.code!, c.id]))
  const windows = nearestPerClinic((free.data ?? []).filter((w: Window) => idOf.has(w.clinicCode)))
  if (!windows.length) return null
  const today = todayIn()
  const dayWord = (at: string) => {
    const date = dateOf(at)
    return date === today ? t('today') : date === addDays(today, 1) ? t('tomorrow') : date.split('-').reverse().slice(0, 2).join('.')
  }
  return (
    <section className="free-today" aria-labelledby="free-today-title">
      <div className="free-today-head">
        <h2 id="free-today-title">{t('freeTitle')}</h2>
        <p className="hint">{t('freeSub')}</p>
      </div>
      <ul className="free-today-list" aria-label={t('freeList')}>
        {windows.map((w) => (
          <li key={w.bookingUrl} className="free-slot">
            <p className="free-slot-when"><span>{dayWord(w.startAt)}</span> <strong className="num">{timeOf(w.startAt)}</strong></p>
            <p className="free-slot-clinic">{w.clinicName}</p>
            <p className="free-slot-meta">{w.doctorName}</p>
            <p className="free-slot-meta">{w.serviceName} · <span className="num">{w.durationMinutes} {t('minutes')}</span>
              {w.priceSom != null && <> · <span className="num">{priceText(lang, w.priceSom)}</span></>}</p>
            {(w.address || w.city) && <p className="free-slot-meta">{withCity(w.address, w.city)}</p>}
            <button type="button" className="btn primary" disabled={busy}
              aria-label={`${t('freeBook')}: ${dayWord(w.startAt)} ${timeOf(w.startAt)}, ${w.clinicName}`}
              onClick={() => onBook(idOf.get(w.clinicCode)!, { serviceId: w.serviceTypeId, doctorId: w.doctorId, date: dateOf(w.startAt), time: timeOf(w.startAt) })}>
              {t('freeBook')}</button>
          </li>
        ))}
      </ul>
      <ToothacheTips lang={lang} />
    </section>
  )
}
