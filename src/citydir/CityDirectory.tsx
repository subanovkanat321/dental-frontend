import { useState } from 'react'

import { siteLinks } from '../lib/siteLinks'
import { Sheet } from '../lab/LabOrderDialog'
import { Loading } from '../layout/Loading'
import { inTelegram, openLink } from '../lib/telegram'
import {
  alreadyMine, KIND_LABEL, ratingText, targetOf, useCityDirectory, useCopyFromDirectory, useDirectoryCities,
  type CityEntry, type CityKind, type CityTarget, type Copied,
} from './api'
import { TishLabs } from './TishLabs'
import './citydir.css'

const KINDS: CityKind[] = ['LAB', 'INSTRUMENTS', 'MATERIALS']

/**
 * «🏙 Справочник: Ош» — поставщики и лаборатории города клиники из 2ГИС (ведёт команда Tish; в городе клиники записей нет
 * или город не указан — Бишкек). Справочник есть в нескольких городах — сверху чипы городов; в чужом городе — чип
 * «с доставкой», а в своём внизу — «Из других городов с доставкой: Бишкек — 15» (одно нажатие). Чипы вида и поиск, карточки:
 * что продают, район и часы, рейтинг, метки; WhatsApp (первый мобильный), «Позвонить», «2ГИС» и «＋ Добавить к себе»
 * (уже есть — «✓ уже у вас»). Открыли из «Лаборатории» — сразу лаборатории, из «Склада» — поставщики.
 * Внизу — «Не нашли своего? Добавьте вручную»: лист своего списка с формой.
 */
export function CityDirectory({ context, onClose, onManual }: {
  /** Откуда открыли: туда и кладём (лаборатория из «Склада» всё равно уйдёт в лаборатории) */
  context: CityTarget
  onClose: () => void
  onManual: () => void
}) {
  const [city, setCity] = useState<string | null>(null)
  const [delivery, setDelivery] = useState(false)
  const cities = useDirectoryCities()
  const list = useCityDirectory(city)
  const info = cities.data
  const shownCity = city ?? info?.city
  const own = info?.clinicCity ?? info?.city
  const away = Boolean(shownCity && own && shownCity !== own)
  // Лаборатории в другой город обычно не возят — подсказка только у поставщиков
  const elsewhere = context === 'SUPPLIER' && !away ? (info?.cities ?? []).filter((c) => c.city !== shownCity && c.delivery > 0) : []
  const pick = (c: string, withDelivery: boolean) => {
    setCity(c === info?.city ? null : c)
    setDelivery(withDelivery)
  }
  const [kind, setKind] = useState<CityKind | null>(context === 'LAB' ? 'LAB' : null)
  const [query, setQuery] = useState('')
  const copy = useCopyFromDirectory()
  const [done, setDone] = useState<Record<number, Copied>>({})
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const shown = (list.data ?? []).filter((e) => {
    if (away && delivery && !e.delivery) return false
    if (kind ? !e.kinds.includes(kind) : context === 'SUPPLIER' && !e.kinds.some((k) => k !== 'LAB')) return false
    const text = [e.name, e.what, e.note, ...e.branches.flatMap((b) => [b.address, b.district])].join(' ').toLowerCase()
    return words.every((w) => text.includes(w))
  })
  const add = (e: CityEntry, to: CityTarget) => copy.mutate({ id: e.id, to }, { onSuccess: (c) => setDone((d) => ({ ...d, [e.id]: c })) })

  return (
    <Sheet title={shownCity ? `🏙 Справочник: ${shownCity}` : '🏙 Справочник'} onClose={onClose} onSubmit={(ev) => ev.preventDefault()} className="city-dir">
      <p className="hint">Склады и зуботехнические лаборатории города — по открытым карточкам 2ГИС. Добавьте к себе — и заказ уйдёт им в WhatsApp из Tish.</p>
      {info?.clinicCity && info.clinicCity !== info.city && city == null && (
        <p className="hint small">В городе {info.clinicCity} справочника пока нет — показываем {info.city}.</p>
      )}
      <div className="city-dir-tools">
        {info && info.cities.length > 1 && (
          <div className="chips-pick city-dir-cities" role="group" aria-label="Город">
            {info.cities.map((c) => (
              <button key={c.city} type="button" className="chip" aria-pressed={c.city === shownCity} onClick={() => pick(c.city, false)}>
                {c.city} <span className="num city-count">{c.entries}</span>
              </button>
            ))}
            {away && (
              <button type="button" className="chip" aria-pressed={delivery} onClick={() => setDelivery(!delivery)}>🚚 с доставкой</button>
            )}
          </div>
        )}
        <div className="chips-pick" role="group" aria-label="Что ищем">
          {KINDS.map((k) => (
            <button key={k} type="button" className="chip" aria-pressed={kind === k} onClick={() => setKind(kind === k ? null : k)}>{KIND_LABEL[k]}</button>
          ))}
        </div>
        <input type="search" className="city-dir-search" placeholder="Поиск: название, район, что продают" aria-label="Поиск по справочнику"
          value={query} onChange={(ev) => setQuery(ev.target.value)} />
      </div>
      {kind === 'LAB' && <TishLabs city={shownCity} words={words} />}
      {list.isPending && <Loading />}
      {list.error && <p className="error">{list.error.message}</p>}
      {list.isSuccess && shown.length === 0 && <p className="hint">Ничего не нашли — попробуйте другое слово или вид.</p>}
      {shown.length > 0 && (
        <ul className="city-dir-list" aria-label="Справочник">
          {shown.map((e) => (
            <CityCard key={e.id} entry={e} to={targetOf(e, context)} done={done[e.id]} busy={copy.isPending && copy.variables?.id === e.id}
              onAdd={add} />
          ))}
        </ul>
      )}
      {copy.error && <p className="error" role="alert">{copy.error.message}</p>}
      {list.isSuccess && elsewhere.length > 0 && (
        <p className="city-dir-manual">
          Из других городов с доставкой:{' '}
          {elsewhere.map((c, i) => (
            <span key={c.city}>{i > 0 && ', '}<button type="button" className="city-link" onClick={() => pick(c.city, true)}>{c.city} — {c.delivery}</button></span>
          ))}
        </p>
      )}
      <p className="city-dir-manual">
        Не нашли своего? <button type="button" className="city-link" onClick={onManual}>Добавьте вручную</button>
      </p>
    </Sheet>
  )
}

function CityCard({ entry: e, to, done, busy, onAdd }: {
  entry: CityEntry
  to: CityTarget
  done: Copied | undefined
  busy: boolean
  onAdd: (e: CityEntry, to: CityTarget) => void
}) {
  const main = e.branches[0]
  const rating = ratingText(e)
  const mine = alreadyMine(e, to) || Boolean(done)
  const where = to === 'LAB' ? 'лабораториях' : 'поставщиках'
  const tags = [e.clinicLab && 'клиника со своей лабораторией', e.delivery && 'доставка', e.wholesale && 'опт'].filter(Boolean) as string[]
  return (
    <li className="city-card">
      <div className="city-card-head">
        <strong>{e.name}</strong>
        {rating && <span className="city-rating num" aria-label={`Рейтинг 2ГИС ${rating}`}>{rating}</span>}
      </div>
      {e.what && <p className="city-what">{e.what}</p>}
      {tags.length > 0 && (
        <p className="city-tags">{tags.map((t) => <span key={t} className="chip small">{t}</span>)}</p>
      )}
      {e.branches.length === 1 && main && (
        <p className="hint small">{[main.district, main.address].filter(Boolean).join(' · ')}{main.hours && <><br />{main.hours}</>}</p>
      )}
      {e.branches.length > 1 && (
        <ul className="city-branches hint small" aria-label={`Точки: ${e.branches.length}`}>
          {e.branches.map((b) => <li key={b.address}>{[b.district, b.address, b.hours].filter(Boolean).join(' · ')}</li>)}
        </ul>
      )}
      {(e.note || e.site) && (
        <p className="hint small">
          {e.note}
          {e.note && e.site && ' · '}
          {siteLinks(e.site).map((s, i) => <span key={s.href}>{i > 0 && ', '}<a href={s.href} target="_blank" rel="noopener noreferrer">{s.text}</a></span>)}
        </p>
      )}
      <div className="city-actions">
        {e.whatsapp && <button type="button" className="btn small" onClick={() => openLink(`https://wa.me/${e.whatsapp}`)}>WhatsApp</button>}
        {e.phone && <a className="btn small" href={`tel:+${e.phone}`} onClick={inTelegram(`tel:+${e.phone}`)}>Позвонить</a>}
        {main?.sourceUrl && <a className="btn small" href={main.sourceUrl} target="_blank" rel="noopener noreferrer">2ГИС</a>}
        {mine
          ? <span className="city-mine" role="status">{done && !done.created ? `✓ уже в ваших ${where}` : done ? `✓ добавили в ${where === 'лабораториях' ? 'лаборатории' : 'поставщики'}` : '✓ уже у вас'}</span>
          : <button type="button" className="btn small primary city-add" disabled={busy} onClick={() => onAdd(e, to)}>＋ Добавить к себе</button>}
      </div>
    </li>
  )
}
