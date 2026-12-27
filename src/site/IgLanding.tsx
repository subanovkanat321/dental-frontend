import { useEffect, useRef, useState, type RefObject } from 'react'

import { ApiError, signupCities, signupClinics, signupIgClaim, type SignupCity, type SignupClinic } from '../api/client'
import { Spinner } from '../layout/Loading'
import { OFFER } from '../lib/brand'
import { LOGO_BIG } from '../lib/logo'

/** Пример сайта клиники — тот же, что в сообщениях клиникам (бэкенд: ClinicOutreach.EXAMPLE_SITE). Поменяли там — поменять здесь. */
export const EXAMPLE_SITE = '/c/55911e8d'

/** «Другой город» — ищем по всем городам (как на /start: от трёх букв). */
const OTHER = ''

/** Сколько букв нужно для поиска (как на сервере: в городе — 2, по всем городам — 3). */
const minLetters = (city: string) => (city === OTHER ? 3 : 2)

/** Регистрация «сама» с /ig: сразу форма, город подставлен, канал — Instagram. */
function createHref(city: string): string {
  const q = new URLSearchParams({ from: 'instagram', new: '1' })
  if (city) q.set('city', city)
  return `/start?${q.toString()}`
}

type Picked = { id: number; state: 'busy' } | { id: number; state: 'inTish' } | null

/**
 * tish.kg/ig — ссылка из шапки Instagram и из сообщений клиникам (2026-12-11, владелец: «где ваша клиника — выбирают город,
 * потом найдите свою клинику, и пример; не нашли — создайте сами»). Одна страница по шагам, без всплывающих окон и
 * Telegram-API — работает во встроенном браузере Instagram:
 * <ol>
 * <li>что такое Tish одной строкой и «Посмотреть пример сайта клиники»;</li>
 * <li>«Где ваша клиника?» — города, где есть клиники из списка 2ГИС и уже подключённые (GET /web/signup/cities), и «Другой город»;</li>
 * <li>«Найдите свою клинику» — поиск внутри города (от двух букв): только название и адрес, «уже в Tish» — у подключённых.
 * Нажали свою — сервер отдаёт её личную ссылку /start?k=… (POST /web/signup/ig/{id}) и отмечает «открыли из Instagram»:
 * регистрация откроется с выбранной клиникой и заполненной формой. Уже в Tish — «Войти» или «Это не я — создать новую»;</li>
 * <li>«Не нашли свою клинику? Создайте сами» — всегда под поиском: /start?from=instagram&new=1&city=….</li>
 * </ol>
 * Поле поиска — без value (как на /start: во встроенном браузере Instagram на Android клавиатура закрывалась от
 * перерисовок поля). Что ищут — не пишем никуда, кроме запроса к серверу.
 */
export function IgLanding({ go = (url: string) => window.location.assign(url) }: { go?: (url: string) => void }) {
  const [cities, setCities] = useState<SignupCity[] | null>(null)
  const [city, setCity] = useState<string | null>(null)
  const searchRef = useRef<HTMLElement>(null)
  useEffect(() => {
    document.title = 'Tish — найдите свою клинику'
    let live = true
    // Не загрузились города — остаётся «Другой город»: поиск по всем и «Создайте сами» работают и так
    signupCities().then((list) => { if (live) setCities(list) }, () => { if (live) setCities([]) })
    return () => { live = false }
  }, [])
  const choose = (c: string) => {
    setCity(c)
    // На телефоне шаг поиска — ниже первого экрана: показываем его сразу
    setTimeout(() => searchRef.current?.scrollIntoView?.({ block: 'start', behavior: 'smooth' }), 0)
  }
  return (
    <main className="site-page ig-page tish-look">
      <header className="site-hero ig-hero">
        <a className="site-hero-home" href="/go" aria-label="Tish — все ссылки"><img src={LOGO_BIG} alt="" width={72} height={72} /></a>
        <div>
          <h1>Tish — бесплатная программа для стоматологии</h1>
          <p>Запись, медкарта и касса, свой сайт клиники с онлайн-записью и каталог tish.kg, где пациенты ищут стоматолога.</p>
        </div>
      </header>
      <a className="btn ig-example" href={EXAMPLE_SITE}>Посмотреть пример сайта клиники ›</a>

      <section className="site-section ig-step" aria-labelledby="ig-city">
        <h2 id="ig-city"><span className="ig-num" aria-hidden="true">1</span> Где ваша клиника?</h2>
        {cities === null ? <p className="hint" role="status"><Spinner />Загружаем города…</p> : (
          <div className="city-chips ig-cities" role="group" aria-label="Город">
            {cities.map((c) => (
              <button key={c.name} type="button" aria-pressed={city === c.name} onClick={() => choose(c.name)}>{c.name}</button>
            ))}
            <button type="button" aria-pressed={city === OTHER} onClick={() => choose(OTHER)}>Другой город</button>
          </div>
        )}
      </section>

      {city !== null && <ClinicFinder key={city} city={city} go={go} sectionRef={searchRef} />}

      <footer className="site-footer">
        <a href="/login">Вход для клиники</a> · <a href="/about">Подробнее о Tish</a> · <a href="/privacy">Конфиденциальность</a>
      </footer>
    </main>
  )
}

/** Шаг 2: поиск своей клиники в выбранном городе и «Создайте сами». */
function ClinicFinder({ city, go, sectionRef }: { city: string; go: (url: string) => void; sectionRef: RefObject<HTMLElement | null> }) {
  const [text, setText] = useState('')
  const [query, setQuery] = useState('')
  /** Ответ поиска — с запросом, на который он пришёл: показываем только ответ на текущий запрос. */
  const [found, setFound] = useState<{ query: string; list: SignupClinic[] | null; error: string | null } | null>(null)
  const [claimError, setClaimError] = useState<string | null>(null)
  const [picked, setPicked] = useState<Picked>(null)
  const min = minLetters(city)
  useEffect(() => {
    const timer = setTimeout(() => setQuery(text.trim().replace(/\s+/g, ' ')), 300)
    return () => clearTimeout(timer)
  }, [text])
  const enough = query.replace(/ /g, '').length >= min
  useEffect(() => {
    if (!enough) return
    let live = true
    signupClinics(query, city || null).then(
      (list) => { if (live) setFound({ query, list, error: null }) },
      (e: unknown) => {
        if (live) setFound({ query, list: null, error: e instanceof ApiError ? e.message : 'Нет связи — проверьте интернет и попробуйте ещё раз' })
      },
    )
    return () => { live = false }
  }, [query, city, enough])
  const current = enough && found?.query === query ? found : null
  const list = current?.list ?? null
  const error = claimError ?? current?.error ?? null

  const pick = async (c: SignupClinic) => {
    if (c.alreadyInTish) {
      setPicked(picked?.id === c.id ? null : { id: c.id, state: 'inTish' })
      return
    }
    setClaimError(null)
    setPicked({ id: c.id, state: 'busy' })
    try {
      go(await signupIgClaim(c.id))
    } catch (e) {
      // Пока смотрели, клинику подключили — «уже в Tish»; пропала из списка или нет связи — текстом, можно «Создайте сами»
      if (e instanceof ApiError && e.problem.code === 'lead-in-tish') {
        setPicked({ id: c.id, state: 'inTish' })
        return
      }
      setPicked(null)
      setClaimError(e instanceof ApiError && e.status !== 0 ? e.message : 'Нет связи — проверьте интернет и попробуйте ещё раз')
    }
  }

  const create = createHref(city)
  return (
    <section ref={sectionRef} className="site-section ig-step" aria-labelledby="ig-find">
      <h2 id="ig-find"><span className="ig-num" aria-hidden="true">2</span> Найдите свою клинику</h2>
      <label className="field ig-search"><span>{city ? `Название или адрес в городе ${city}` : 'Название или адрес'}</span>
        <input type="search" name="igSearch" maxLength={100} autoComplete="off" enterKeyHint="search"
          placeholder="Например, «Улыбка» или «Токтогула»" onChange={(ev) => { setText(ev.target.value); setClaimError(null) }} /></label>
      {!enough && <p className="hint small">Введите {min} буквы названия или улицы — покажем клиники{city ? ` города ${city}` : ''}</p>}
      {enough && list === null && !error && <p className="hint small" role="status"><Spinner />Ищем…</p>}
      {error && <p className="error" role="alert">{error}</p>}
      {list && list.length === 0 && <p className="hint" role="status">Не нашли «{query}». Попробуйте другое слово — или создайте клинику сами.</p>}
      {list && list.length > 0 && (
        <ul className="ig-clinics" aria-label="Найденные клиники">
          {list.map((c) => (
            <li key={c.id}>
              <button type="button" className="ig-clinic" aria-expanded={c.alreadyInTish ? picked?.id === c.id : undefined}
                disabled={picked?.state === 'busy'} onClick={() => void pick(c)}>
                <span className="ig-clinic-text">
                  <b>{c.name}</b>
                  {c.address && <span className="ig-clinic-where">{c.address}</span>}
                </span>
                {c.alreadyInTish ? <span className="site-badge ok">уже в Tish</span>
                  : picked?.id === c.id && picked.state === 'busy' ? <Spinner /> : <span className="go-arrow" aria-hidden="true">›</span>}
              </button>
              {picked?.id === c.id && picked.state === 'inTish' && (
                <div className="ig-in-tish" role="note">
                  <p>Ваша клиника уже в Tish — войдите своим логином. Нет доступа — попросите руководителя клиники добавить вас.</p>
                  <div className="ig-actions">
                    <a className="btn primary" href="/login">Войти</a>
                    <a className="btn" href={create}>Это не я — создать новую</a>
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      <div className="ig-create">
        <b>Не нашли свою клинику?</b>
        <a className="btn primary" href={create}>{OFFER}</a>
        <span className="hint small">Регистрация за минуту: название, город, имя и телефон</span>
      </div>
    </section>
  )
}
