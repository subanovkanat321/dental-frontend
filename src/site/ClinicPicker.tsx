import { useEffect, useMemo, useState, type FormEvent } from 'react'

import type { Schemas } from '../api/client'
import { cityName } from '../lib/clinicSearch'
import { CONCERN_EXAMPLES, matchConcern, type ConcernMatch } from '../lib/concern'
import { useNearMe } from '../lib/nearMe'
import { catalogLink, cityIn, PICK_TEXTS, pickClinics, presetAvailable, PRESETS, TOPIC_LABELS, topicLabel as label, type FreeSlot, type PresetKey } from '../lib/pick'
import { todayIn } from '../lib/time'
import { Cheapest } from './Cheapest'
import type { FreeWindow } from './FreeToday'
import type { PriceTopic } from './Prices'
import { getJson, type DirectoryClinic } from './web'
import './picker.css'

type Lang = 'ru' | 'ky'

/** Сколько чипов услуг видно сразу; остальные — «Ещё». */
const TOPICS_SHOWN = 6

/** Сколько клиник в подборке сразу и после «Показать ещё». */
const ROWS_SHOWN = 4
const ROWS_MORE = 10

const TEXTS = {
  ru: {
    kicker: 'Подбор клиники', title: 'Подобрать клинику',
    sub: 'Сравним цены из прайсов клиник, проверенные оценки и свободное время — и покажем, почему клиника в списке.',
    city: 'Город', allCities: 'Все города',
    concern: 'Опишите, что беспокоит', concernPh: 'Например: болит зуб ночью', concernGo: 'Подобрать',
    looks: 'Похоже, вам нужно:', notDiagnosis: 'Это не диагноз — точно скажет врач на осмотре.',
    urgent: 'Если болит сильно — посмотрите, где свободно сегодня.', showToday: 'Свободно сегодня',
    unknown: 'Не поняли — выберите услугу ниже или начните с консультации.', askAi: 'Спросить ИИ',
    aiAsking: 'Думаем…', aiNote: 'Текст не сохраняем.', aiFailed: 'ИИ сейчас не ответил — выберите услугу ниже.',
    service: 'Услуга', anyService: 'Любая', moreTopics: 'Ещё услуги', lessTopics: 'Свернуть',
    presets: 'Что важнее', reset: 'Сбросить',
    nearAsking: 'Ищем, где вы…', nearHint: 'Где вы, знает только ваш телефон: мы это не сохраняем и никуда не отправляем.',
    nearDenied: 'Геопозиция недоступна — напишите район или улицу:', districtPh: 'Например: Джал, Асанбая, Токтогула',
    results: (n: number) => `Подходит: ${n}`, none: 'Под это пока ничего нет — попробуйте другую кнопку или город.',
    noPrice: 'У клиник ещё нет цены на эту услугу в прайсе — уточните при записи.',
    book: 'Записаться', more: 'Подробнее', showMore: 'Показать ещё', all: 'Все клиники и фильтры →',
    why: 'Почему здесь', verified: '✓ Проверена Tish',
  },
  ky: {
    kicker: 'Клиника тандоо', title: 'Клиника тандап берели',
    sub: 'Клиникалардын прайстарындагы бааларды, текшерилген бааларды жана бош убакытты салыштырып, эмне үчүн тизмеде экенин көрсөтөбүз.',
    city: 'Шаар', allCities: 'Бардык шаарлар',
    concern: 'Эмне тынчсыздандырат — жазыңыз', concernPh: 'Мисалы: түнү тиш ооруйт', concernGo: 'Тандоо',
    looks: 'Сизге керек болушу мүмкүн:', notDiagnosis: 'Бул диагноз эмес — так врач кароодо айтат.',
    urgent: 'Катуу ооруса — бүгүн кайда бош экенин караңыз.', showToday: 'Бүгүн бош',
    unknown: 'Түшүнгөн жокпуз — төмөндөн кызматты тандаңыз же консультациядан баштаңыз.', askAi: 'ИИден суроо',
    aiAsking: 'Ойлонуп жатабыз…', aiNote: 'Текстти сактабайбыз.', aiFailed: 'ИИ азыр жооп берген жок — төмөндөн кызматты тандаңыз.',
    service: 'Кызмат', anyService: 'Баары', moreTopics: 'Дагы кызматтар', lessTopics: 'Жыйноо',
    presets: 'Эмнеси маанилүү', reset: 'Тазалоо',
    nearAsking: 'Кайда экениңизди издеп жатабыз…', nearHint: 'Кайда экениңизди телефонуңуз гана билет: сактабайбыз, эч жакка жибербейбиз.',
    nearDenied: 'Геолокация жеткиликсиз — районуңузду же көчөнү жазыңыз:', districtPh: 'Мисалы: Жал, Асанбай, Токтогул',
    results: (n: number) => `Туура келет: ${n}`, none: 'Азырынча эч нерсе жок — башка баскычты же шаарды тандаңыз.',
    noPrice: 'Клиникалардын прайсында бул кызматтын баасы жок — жазылууда сураңыз.',
    book: 'Жазылуу', more: 'Кененирээк', showMore: 'Дагы көрсөтүү', all: 'Бардык клиникалар жана чыпкалар →',
    why: 'Эмне үчүн бул жерде', verified: '✓ Tish текшерген',
  },
}

/** Ответ POST /web/concern — тема по тексту от ИИ (если включено на сервере). */
type ConcernAnswer = Schemas['ConcernControllerAnswer']

/**
 * «Подобрать клинику» — крупный блок на главной tish.kg и в каталоге /clinics (2026-12-02): большой выбор города (помним в
 * браузере — не личные данные), «Опишите, что беспокоит» (правила lib/concern.ts, ИИ — только по кнопке, если правила не
 * поняли и ИИ включён на сервере), чипы услуг, кнопки «Дешевле всего», «Лучшая оценка», «Ближе всего», «Свободно сегодня»,
 * «Вечером», «В выходные», «Рассрочка», «Детский врач», языки — и у каждой клиники «почему здесь» (lib/pick.ts). С услугой
 * — «Где дешевле» по серверным ценам страниц /prices. Город общий со списком ниже: его выбирает родитель (useClinicFilter).
 */
export function ClinicPicker({ clinics, topics, lang, city, cities, onCity }: {
  clinics: DirectoryClinic[]
  topics: PriceTopic[]
  lang: Lang
  city: string
  cities: { city: string; count: number }[]
  onCity: (city: string) => void
}) {
  const t = TEXTS[lang]
  const p = PICK_TEXTS[lang]
  const [preset, setPreset] = useState<PresetKey | null>(null)
  const [topic, setTopic] = useState<string | null>(null)
  const [allTopics, setAllTopics] = useState(false)
  const [text, setText] = useState('')
  const [match, setMatch] = useState<ConcernMatch | null | 'none' | undefined>(undefined)
  const [ai, setAi] = useState(false)
  const [aiState, setAiState] = useState<'idle' | 'asking' | 'failed'>('idle')
  const [district, setDistrict] = useState('')
  const [shown, setShown] = useState(ROWS_SHOWN)
  const near = useNearMe()

  // «Свободно сегодня»: ближайшее окно каждой клиники города (сервер кэширует, до двух окон на клинику)
  const [free, setFree] = useState<Map<string, FreeSlot>>(new Map())
  useEffect(() => {
    let cancelled = false
    void getJson<FreeWindow[]>(city ? `/web/free-today?city=${encodeURIComponent(city)}` : '/web/free-today').then(({ data }) => {
      if (cancelled) return
      const map = new Map<string, FreeSlot>()
      for (const w of Array.isArray(data) ? data : []) {
        const old = map.get(w.pageUrl)
        if (!old || w.startAt < old.startAt) map.set(w.pageUrl, { startAt: w.startAt, bookingUrl: w.bookingUrl })
      }
      setFree(map)
    })
    return () => { cancelled = true }
  }, [city])
  // Кнопка «Спросить ИИ» — только если сервер разрешил (ключ и выключатель DENTAL_CONCERN_AI)
  useEffect(() => {
    void getJson<Schemas['ConcernControllerInfo']>('/web/concern').then(({ data }) => setAi(Boolean(data?.ai)))
  }, [])

  const inCity = useMemo(() => clinics.filter((c) => !city || c.city === city), [clinics, city])
  const available = PRESETS.filter((k) => presetAvailable(k, inCity, free) || preset === k)
  const known = new Set(topics.map((x) => x.slug))
  const topicChips = TOPIC_LABELS.map(([slug]) => slug).filter((slug) => known.has(slug) || slug === topic)
  const visibleTopics = allTopics ? topicChips : topicChips.slice(0, TOPICS_SHOWN)
  if (topic && !visibleTopics.includes(topic)) visibleTopics.push(topic)
  const topicLabel = topic ? label(topic, lang) : undefined
  const rows = pickClinics({
    clinics, preset, topic, topicLabel, city, lang, free, district,
    near: preset === 'near' ? near.point : null,
  })
  const current = topics.find((x) => x.slug === topic)
  const citySpread = current?.cities.find((c) => c.name === city)
  const spread = city ? citySpread?.spread : current?.spread
  const where = cityIn(city || (current && current.cities.length === 1 ? current.cities[0]!.name : ''), lang)

  const choose = (k: PresetKey) => {
    setShown(ROWS_SHOWN)
    if (preset === k) {
      setPreset(null)
      if (k === 'near') near.off()
      return
    }
    setPreset(k)
    if (k === 'near' && near.state.status !== 'on' && near.state.status !== 'asking') void near.toggle()
  }
  const applyMatch = (m: ConcernMatch | null) => {
    setMatch(m ?? 'none')
    setAiState('idle')
    setShown(ROWS_SHOWN)
    if (!m) return
    setTopic(m.topic === 'detskiy-stomatolog' || known.has(m.topic) ? m.topic : null)
    if (m.kids && m.topic !== 'detskiy-stomatolog' && inCity.some((c) => c.kids)) setPreset('kids')
  }
  const submit = (e?: FormEvent) => {
    e?.preventDefault()
    ;(document.activeElement as HTMLElement | null)?.blur?.()
    applyMatch(matchConcern(text))
  }
  const askAi = async () => {
    setAiState('asking')
    try {
      // Текст — только в теле запроса (не в адресе) и только по кнопке; сервер его не хранит
      const response = await fetch('/web/concern', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Dental-Web': '1' },
        body: JSON.stringify({ text: text.slice(0, 300) }) })
      const data = response.ok ? (await response.json()) as ConcernAnswer : null
      if (data?.topic) applyMatch({ topic: data.topic, urgent: data.urgent, kids: data.kids })
      else setAiState('failed')
    } catch {
      setAiState('failed')
    }
  }
  const reset = () => {
    setPreset(null)
    setTopic(null)
    setText('')
    setMatch(undefined)
    setDistrict('')
    setShown(ROWS_SHOWN)
    near.off()
  }
  const matched = match && match !== 'none' ? match : null
  const busy = preset || topic

  return (
    <section className="finder" aria-labelledby="finder-title">
      <div className="finder-glow" aria-hidden="true"><i /><i /><i /></div>
      <div className="finder-panel">
        <header className="finder-head">
          <p className="finder-kicker">{t.kicker}</p>
          <h2 id="finder-title">{t.title}</h2>
          <p className="finder-sub">{t.sub}</p>
        </header>

        {cities.length > 1 ? (
          <div className="finder-cities" role="group" aria-label={t.city}>
            <button type="button" aria-pressed={!city} onClick={() => onCity('')}>{t.allCities}</button>
            {cities.map((c) => (
              <button key={c.city} type="button" aria-pressed={city === c.city} onClick={() => onCity(city === c.city ? '' : c.city)}>
                {cityName(c.city, lang)} <span className="count">{c.count}</span>
              </button>
            ))}
          </div>
        ) : cities.length === 1 && (
          // Город в каталоге один — выбирать нечего, просто видно, где ищем
          <p className="finder-one-city"><span aria-hidden="true">📍</span> {cityName(cities[0]!.city, lang)}</p>
        )}

        <form className="finder-concern" onSubmit={submit} role="search" aria-label={t.concern}>
          <label htmlFor="finder-concern">{t.concern}</label>
          <div className="finder-concern-row">
            <input id="finder-concern" type="text" value={text} maxLength={300} placeholder={t.concernPh} enterKeyHint="search" autoComplete="off"
              onChange={(e) => { setText(e.target.value); if (match) setMatch(undefined) }} />
            <button type="submit" className="finder-go">{t.concernGo}</button>
          </div>
          <div className="finder-examples">
            {CONCERN_EXAMPLES[lang].map((ex) => (
              <button key={ex} type="button" onClick={() => { setText(ex); applyMatch(matchConcern(ex)) }}>{ex}</button>
            ))}
          </div>
          {matched && (
            <div className="finder-answer" role="status">
              <p><span>{t.looks}</span> <strong>{label(matched.topic, lang)}</strong>{matched.kids && matched.topic !== 'detskiy-stomatolog' ? ` · ${p.presets.kids.toLowerCase()}` : ''}</p>
              {matched.urgent && available.includes('today') && (
                <p>{t.urgent} <button type="button" className="finder-link" onClick={() => choose('today')}>{t.showToday} →</button></p>
              )}
              <p className="finder-fine">{t.notDiagnosis}</p>
            </div>
          )}
          {match === 'none' && (
            <div className="finder-answer" role="status">
              <p>{aiState === 'failed' ? t.aiFailed : t.unknown}</p>
              {ai && aiState !== 'failed' && (
                <p><button type="button" className="finder-link" disabled={aiState === 'asking'} onClick={() => void askAi()}>
                  ✨ {aiState === 'asking' ? t.aiAsking : t.askAi}</button> <span className="finder-fine">{t.aiNote} {t.notDiagnosis}</span></p>
              )}
            </div>
          )}
        </form>

        {topicChips.length > 0 && (
          <div className="finder-row">
            <span className="finder-label" id="finder-service">{t.service}</span>
            <div className="finder-chips" role="group" aria-labelledby="finder-service">
              <button type="button" aria-pressed={!topic} onClick={() => setTopic(null)}>{t.anyService}</button>
              {visibleTopics.map((slug) => (
                <button key={slug} type="button" aria-pressed={topic === slug} onClick={() => { setTopic(topic === slug ? null : slug); setShown(ROWS_SHOWN) }}>
                  {label(slug, lang)}
                </button>
              ))}
              {topicChips.length > TOPICS_SHOWN && (
                <button type="button" className="finder-more" aria-expanded={allTopics} onClick={() => setAllTopics(!allTopics)}>
                  {allTopics ? t.lessTopics : `${t.moreTopics} · ${topicChips.length - TOPICS_SHOWN}`}
                </button>
              )}
            </div>
          </div>
        )}

        <div className="finder-row">
          <span className="finder-label" id="finder-presets">{t.presets}</span>
          <div className="finder-presets" role="group" aria-labelledby="finder-presets">
            {available.map((k) => (
              <button key={k} type="button" aria-pressed={preset === k} aria-busy={k === 'near' && near.state.status === 'asking'} onClick={() => choose(k)}>
                <span aria-hidden="true">{PRESET_ICON[k]}</span> {k === 'near' && near.state.status === 'asking' ? t.nearAsking : p.presets[k]}
              </button>
            ))}
            {busy && <button type="button" className="finder-reset" onClick={reset}>{t.reset}</button>}
          </div>
        </div>
        {preset === 'near' && near.state.status === 'on' && <p className="finder-fine" role="status">{t.nearHint}</p>}
        {preset === 'near' && near.state.status === 'denied' && (
          <label className="finder-district">
            <span>{t.nearDenied}</span>
            <input type="text" value={district} placeholder={t.districtPh} autoComplete="off" onChange={(e) => setDistrict(e.target.value)} />
          </label>
        )}

        {current && spread && (
          <Cheapest spread={spread} lang={lang} date={todayIn()}
            what={lang === 'ky' ? label(current.slug, lang).toLowerCase() : current.genitive}
            where={city ? cityIn(city, lang) : current.cities.length === 1 ? where : ''}
            compareUrl={citySpread && current.cities.length > 1 ? `${current.url}/${citySpread.slug}` : current.url} />
        )}

        {(busy || matched) && (
          <div className="finder-results" aria-live="polite">
            <p className="finder-count">{rows.length ? t.results(rows.length) : (preset === 'cheap' || (topic && !rows.length)) && topic ? t.noPrice : t.none}</p>
            {rows.length > 0 && (
              <ol className="finder-list">
                {rows.slice(0, shown).map(({ c, reasons, free: slot }) => (
                  <li key={c.pageUrl} className="finder-card">
                    <div className="finder-card-main">
                      <h3><a href={c.pageUrl}>{c.name || 'Стоматология'}</a></h3>
                      <ul className="finder-why" aria-label={t.why}>
                        {reasons.map((r) => <li key={r.text} className={r.main ? 'main' : undefined}>{r.text}</li>)}
                        {c.verified && <li className="ok">{t.verified}</li>}
                      </ul>
                      {c.address && <p className="finder-address">{c.address}</p>}
                    </div>
                    <div className="finder-card-actions">
                      <a className="finder-book" href={(preset === 'today' && slot?.bookingUrl) || c.bookingUrl || `${c.pageUrl}#book`}>{t.book}</a>
                      <a className="finder-ghost" href={c.pageUrl}>{t.more}</a>
                    </div>
                  </li>
                ))}
              </ol>
            )}
            <div className="finder-foot">
              {rows.length > shown && <button type="button" className="finder-ghost" onClick={() => setShown(ROWS_MORE)}>{t.showMore}</button>}
              <a className="finder-all" href={catalogLink(preset, topic ? label(topic, 'ru') : '')}>{t.all}</a>
            </div>
          </div>
        )}
      </div>
    </section>
  )
}

/** Значок у кнопки — узнать с одного взгляда (правило эмодзи DESIGN.md: у кнопок действий можно). */
const PRESET_ICON: Record<PresetKey, string> = {
  cheap: '💸', rating: '⭐', near: '📍', today: '🕐', evening: '🌙', weekend: '📅', installments: '💳', kids: '🧒', ky: '🗣', en: '🗣',
}
