import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'

import type { Schemas } from '../api/client'
import { LineIcon, type LineIconName } from '../layout/LineIcon'
import { cityName } from '../lib/clinicSearch'
import { CONCERN_EXAMPLES, matchConcern, type ConcernMatch } from '../lib/concern'
import { useNearMe } from '../lib/nearMe'
import { useMedia } from '../lib/useMedia'
import { catalogLink, cityIn, PICK_TEXTS, pickRelaxed, presetAvailable, PRESETS, TOPIC_LABELS, topicLabel as label, type FreeSlot, type PresetKey, type Reason, type Relaxed } from '../lib/pick'
import { plural } from '../lib/plural'
import { todayIn } from '../lib/time'
import { Cheapest } from './Cheapest'
import type { PriceTopic } from './Prices'
import { getJson, loadFreeToday, type DirectoryClinic } from './web'
import './picker.css'

type Lang = 'ru' | 'ky' | 'en'

/** Сколько чипов услуг видно сразу; остальные — «Ещё». */
const TOPICS_SHOWN = 6

/** Строки кнопок на главной: у кого болит — первым «Свободно сегодня». Сколько кнопок видно на компьютере сразу. */
const BAR_PRESETS: readonly PresetKey[] = ['today', 'near', 'rating', 'cheap', 'evening', 'weekend', 'installments', 'kids', 'ky', 'en']
const BAR_PRESETS_SHOWN = 4
const BAR_TOPICS = 4
const BAR_TOPICS_WIDE = 5

/** Сколько клиник в подборке сразу и после «Показать ещё». */
const ROWS_SHOWN = 4
const ROWS_MORE = 10

const TEXTS = {
  ru: {
    title: 'Подобрать клинику',
    sub: 'Цены из прайсов, проверенные оценки и свободное время — и почему клиника в списке.',
    city: 'Город', allCities: 'Все города',
    concern: 'Опишите, что беспокоит', concernPh: 'Например: болит зуб ночью', concernGo: 'Подобрать',
    looks: 'Похоже, вам нужно:', notDiagnosis: 'Это не диагноз — точно скажет врач на осмотре.',
    urgent: 'Если болит сильно — посмотрите, где свободно сегодня.', showToday: 'Свободно сегодня',
    unknown: 'Не поняли — выберите услугу ниже или начните с консультации.', askAi: 'Спросить ИИ',
    aiAsking: 'Думаем…', aiNote: 'Текст не сохраняем.', aiFailed: 'ИИ сейчас не ответил — выберите услугу ниже.',
    service: 'Услуга', anyService: 'Любая', moreTopics: 'Ещё услуги', lessTopics: 'Свернуть',
    presets: 'Что важнее', reset: 'Сбросить',
    nearAsking: 'Ищем, где вы…', nearHint: 'Где вы, знает только ваш телефон: мы это не сохраняем и никуда не отправляем.',
    nearOff: 'Не получилось узнать, где вы: разрешите доступ к геопозиции или напишите улицу в поиске.', barMore: 'Ещё',
    nearDenied: 'Геопозиция недоступна — напишите район или улицу:', districtPh: 'Например: Джал, Асанбая, Токтогула',
    results: (n: number) => `Подходит: ${n}`, none: 'Под это пока ничего нет — попробуйте другую кнопку или город.',
    noPrice: 'У клиник ещё нет цены на эту услугу в прайсе — уточните при записи.',
    book: 'Записаться', more: 'Подробнее', showMore: 'Показать ещё', all: 'Все клиники и фильтры →',
    why: 'Почему здесь', verified: '✓ Проверена Tish',
    found: (n: number, where: string) => `Нашли ${n} ${plural(n, 'клинику', 'клиники', 'клиник')} ${where}`,
    total: (n: number, where: string) => `${n} ${plural(n, 'клиника', 'клиники', 'клиник')} ${where}`,
    show: (n: number) => `Посмотреть клиники (${n})`,
    relax: {
      preset: (a: string, where: string) => `Точно под «${a}» ${where} пока ничего — показываем без этого условия.`,
      topic: (a: string, where: string) => `«${a}» пока нет в прайсах клиник ${where} — показываем другие клиники, услугу уточните при записи.`,
      both: (a: string, b: string, where: string) => `Под «${a}» и «${b}» ${where} пока ничего — показываем все клиники ${where}.`,
      city: (where: string) => `${where.charAt(0).toUpperCase()}${where.slice(1)} под это пока ничего — показываем клиники других городов.`,
    },
  },
  ky: {
    title: 'Клиника тандап берели',
    sub: 'Прайстагы баалар, текшерилген баалар жана бош убакыт — жана эмне үчүн тизмеде.',
    city: 'Шаар', allCities: 'Бардык шаарлар',
    concern: 'Эмне тынчсыздандырат — жазыңыз', concernPh: 'Мисалы: түнү тиш ооруйт', concernGo: 'Тандоо',
    looks: 'Сизге керек болушу мүмкүн:', notDiagnosis: 'Бул диагноз эмес — так врач кароодо айтат.',
    urgent: 'Катуу ооруса — бүгүн кайда бош экенин караңыз.', showToday: 'Бүгүн бош',
    unknown: 'Түшүнгөн жокпуз — төмөндөн кызматты тандаңыз же консультациядан баштаңыз.', askAi: 'ИИден суроо',
    aiAsking: 'Ойлонуп жатабыз…', aiNote: 'Текстти сактабайбыз.', aiFailed: 'ИИ азыр жооп берген жок — төмөндөн кызматты тандаңыз.',
    service: 'Кызмат', anyService: 'Баары', moreTopics: 'Дагы кызматтар', lessTopics: 'Жыйноо',
    presets: 'Эмнеси маанилүү', reset: 'Тазалоо',
    nearAsking: 'Кайда экениңизди издеп жатабыз…', nearHint: 'Кайда экениңизди телефонуңуз гана билет: сактабайбыз, эч жакка жибербейбиз.',
    nearOff: 'Кайда экениңизди билүү мүмкүн болгон жок: геолокацияга уруксат бериңиз же издөөгө көчөнү жазыңыз.', barMore: 'Дагы',
    nearDenied: 'Геолокация жеткиликсиз — районуңузду же көчөнү жазыңыз:', districtPh: 'Мисалы: Жал, Асанбай, Токтогул',
    results: (n: number) => `Туура келет: ${n}`, none: 'Азырынча эч нерсе жок — башка баскычты же шаарды тандаңыз.',
    noPrice: 'Клиникалардын прайсында бул кызматтын баасы жок — жазылууда сураңыз.',
    book: 'Жазылуу', more: 'Кененирээк', showMore: 'Дагы көрсөтүү', all: 'Бардык клиникалар жана чыпкалар →',
    why: 'Эмне үчүн бул жерде', verified: '✓ Tish текшерген',
    found: (n: number, where: string) => `${where} ${n} клиника табылды`,
    total: (n: number, where: string) => `${where} ${n} клиника`,
    show: (n: number) => `Клиникаларды көрүү (${n})`,
    relax: {
      preset: (a: string, where: string) => `${where} «${a}» боюнча азырынча жок — бул шартсыз көрсөтөбүз.`,
      topic: (a: string, where: string) => `${where} клиникалардын прайсында «${a}» азырынча жок — башка клиникаларды көрсөтөбүз, кызматты жазылууда сураңыз.`,
      both: (a: string, b: string, where: string) => `${where} «${a}» жана «${b}» боюнча азырынча жок — бардык клиникаларды көрсөтөбүз.`,
      city: (where: string) => `${where} азырынча жок — башка шаарлардын клиникаларын көрсөтөбүз.`,
    },
  },
  en: {
    title: 'Find a clinic',
    sub: 'Prices from price lists, verified ratings and free times — and why each clinic is on the list.',
    city: 'City', allCities: 'All cities',
    concern: 'Describe what bothers you', concernPh: 'For example: toothache at night', concernGo: 'Find',
    looks: 'Looks like you need:', notDiagnosis: 'This is not a diagnosis — the dentist will tell you for sure at the check-up.',
    urgent: 'If it hurts a lot, see where there’s a free time today.', showToday: 'Free today',
    unknown: 'We didn’t get that — choose a service below or start with a consultation.', askAi: 'Ask AI',
    aiAsking: 'Thinking…', aiNote: 'We don’t save the text.', aiFailed: 'AI didn’t answer just now — choose a service below.',
    service: 'Service', anyService: 'Any', moreTopics: 'More services', lessTopics: 'Show less',
    presets: 'What matters most', reset: 'Reset',
    nearAsking: 'Finding your location…', nearHint: 'Only your phone knows where you are: we don’t save it or send it anywhere.',
    nearOff: 'Couldn’t find your location: allow location access or type a street in the search box.', barMore: 'More',
    nearDenied: 'Location unavailable — type your district or street:', districtPh: 'For example: Dzhal, Asanbay, Toktogula',
    results: (n: number) => `Matches: ${n}`, none: 'Nothing fits yet — try another button or city.',
    noPrice: 'The clinics don’t list a price for this service yet — ask when you book.',
    book: 'Book', more: 'Details', showMore: 'Show more', all: 'All clinics and filters →',
    why: 'Why it’s here', verified: '✓ Verified by Tish',
    found: (n: number, where: string) => `Found ${n} ${n === 1 ? 'clinic' : 'clinics'} ${where}`,
    total: (n: number, where: string) => `${n} ${n === 1 ? 'clinic' : 'clinics'} ${where}`,
    show: (n: number) => `See clinics (${n})`,
    relax: {
      preset: (a: string, where: string) => `Nothing matches “${a}” ${where} yet — showing results without it.`,
      topic: (a: string, where: string) => `“${a}” isn’t in clinic price lists ${where} yet — showing other clinics; ask about the service when you book.`,
      both: (a: string, b: string, where: string) => `Nothing matches “${a}” and “${b}” ${where} yet — showing all clinics ${where}.`,
      city: (where: string) => `Nothing ${where} yet — showing clinics in other cities.`,
    },
  },
}

/**
 * Подборка для страницы, у которой свой список клиник (главная tish.kg, 2026-12-11, владелец: «почему клиники дублируются?»):
 * блок не рисует свои карточки, а отдаёт порядок, «почему здесь» и ссылку на запись — список страницы показывает их
 * у своих карточек. active — выбрана кнопка, услуга или понят текст; иначе список страницы — в своём обычном порядке.
 */
export type PickState = {
  active: boolean
  rows: { c: DirectoryClinic; reasons: Reason[]; book: string }[]
  /** что выбрано: «Кариес и пломба · 💸 Дешевле всего» */
  chosen: string
  /** условие ослабили — почему список шире, чем просили */
  relaxText: string | null
  /** в городе ничего — подборка из других городов (список страницы показывает их, а не пустой город) */
  otherCities: boolean
  /** подобрано по словам из поиска страницы — искать эти слова в названиях клиник уже не нужно */
  heard: boolean
  reset: () => void
}

/** Ответ POST /web/concern — тема по тексту от ИИ (если включено на сервере). */
type ConcernAnswer = Schemas['ConcernControllerAnswer']

/**
 * «Подобрать клинику» — крупный блок на главной tish.kg и в каталоге /clinics (2026-12-02): большой выбор города (помним в
 * браузере — не личные данные), «Опишите, что беспокоит» (правила lib/concern.ts, ИИ — только по кнопке, если правила не
 * поняли и ИИ включён на сервере), чипы услуг, кнопки «Дешевле всего», «Лучшая оценка», «Ближе всего», «Свободно сегодня»,
 * «Вечером», «В выходные», «Рассрочка», «Детский врач», языки — и у каждой клиники «почему здесь» (lib/pick.ts). С услугой
 * — «Где дешевле» по серверным ценам страниц /prices. Город общий со списком ниже: его выбирает родитель (useClinicFilter).
 * С host (главная и /clinics) своих карточек нет: подборку показывает список страницы, «Посмотреть клиники» — host.onShow.
 * С bar (главная, 2026-12-31) — только строки кнопок прямо над списком: поиск, город и «рядом» у страницы свои.
 */
export function ClinicPicker({ clinics, topics, lang, city, cities, onCity, host, bar }: {
  clinics: DirectoryClinic[]
  topics: PriceTopic[]
  lang: Lang
  city: string
  cities: { city: string; count: number }[]
  onCity: (city: string) => void
  host?: { onPick: (pick: PickState) => void; onShow: () => void }
  /** said — слова из поиска страницы, по которым не нашлось ни одной клиники: «ночью болит зуб» подбираем по смыслу; clear — стереть их */
  bar?: { said: string; clear: () => void; near: ReturnType<typeof useNearMe> }
}) {
  const t = TEXTS[lang]
  const p = PICK_TEXTS[lang]
  const [preset, setPreset] = useState<PresetKey | null>(null)
  const [chosenTopic, setTopic] = useState<string | null>(null)
  const [allTopics, setAllTopics] = useState(false)
  const [allPresets, setAllPresets] = useState(false)
  const wide = useMedia('(min-width: 1000px)')
  const roomy = useMedia('(min-width: 1440px)')
  const [text, setText] = useState('')
  const [match, setMatch] = useState<ConcernMatch | null | 'none' | undefined>(undefined)
  const [ai, setAi] = useState(false)
  const [aiState, setAiState] = useState<'idle' | 'asking' | 'failed'>('idle')
  const [asked, setAsked] = useState<{ said: string; match: ConcernMatch } | null>(null)
  const [district, setDistrict] = useState('')
  const [shown, setShown] = useState(ROWS_SHOWN)
  // Подборку попросили без кнопок («Подобрать» с пустым полем или «Посмотреть клиники») — показать лучшие по оценке
  const [open, setOpen] = useState(false)
  const ownNear = useNearMe()
  const near = bar?.near ?? ownNear
  // «Подобрать» и «Посмотреть клиники»: к подборке и фокус на её заголовок (экранная читалка прочтёт «Нашли …»).
  // Скролл — после отрисовки: подборки до нажатия могло не быть
  const resultsRef = useRef<HTMLDivElement>(null)
  const [jump, setJump] = useState(0)
  useEffect(() => {
    const el = resultsRef.current
    if (!jump || !el) return
    const reduce = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    el.scrollIntoView?.({ behavior: reduce ? 'auto' : 'smooth', block: 'start' })
    el.focus({ preventScroll: true })
  }, [jump])
  const reveal = () => {
    if (host) host.onShow()
    else { setOpen(true); setJump((n) => n + 1) }
  }
  // Выбрали услугу — опускаем к «Что важнее», выбрали «что важнее» — к «Нашли N · Посмотреть клиники» (владелец,
  // 2026-12-04: «нажали кнопку — чуть опустим на следующий шаг»). Следующий шаг — по центру экрана, без прыжка к самому низу
  const presetsRef = useRef<HTMLDivElement>(null)
  const barRef = useRef<HTMLDivElement>(null)
  const nudge = (to: { current: HTMLElement | null }) => {
    requestAnimationFrame(() => {
      const reduce = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
      to.current?.scrollIntoView?.({ behavior: reduce ? 'auto' : 'smooth', block: 'center' })
    })
  }

  // «Свободно сегодня»: ближайшее окно каждой клиники города (сервер кэширует, до двух окон на клинику)
  const [free, setFree] = useState<Map<string, FreeSlot>>(new Map())
  useEffect(() => {
    let cancelled = false
    void loadFreeToday(city).then((windows) => {
      if (cancelled) return
      const map = new Map<string, FreeSlot>()
      for (const w of windows) {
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
  const hasPoints = clinics.some((c) => c.lat != null)
  const available = PRESETS.filter((k) => presetAvailable(k, inCity, free) || preset === k)
  const known = new Set(topics.map((x) => x.slug))
  // Слова из поиска страницы: правила, а не поняли — ответ ИИ на эти же слова (спросили кнопкой)
  const said = bar?.said.trim() ?? ''
  const heard = said ? matchConcern(said) ?? (asked?.said === said ? asked.match : null) : null
  const heardTopic = heard && (heard.topic === 'detskiy-stomatolog' || known.has(heard.topic)) ? heard.topic : null
  const topic = chosenTopic ?? heardTopic
  const topicChips = TOPIC_LABELS.map(([slug]) => slug).filter((slug) => known.has(slug) || slug === topic)
  const visibleTopics = allTopics || bar ? [...topicChips] : topicChips.slice(0, TOPICS_SHOWN)
  if (topic && !visibleTopics.includes(topic)) visibleTopics.push(topic)
  const topicLabel = topic ? label(topic, lang) : undefined
  // «Ближе всего», пока телефон не ответил, где вы (и района нет), — просто лучшие, без «ничего не нашли»
  const nearWaiting = preset === 'near' && !near.point && !district.trim()
  // Город один на весь каталог — считаем его выбранным: «дешевле всех в Бишкеке», а не «в каталоге»
  const pickCity = city || (cities.length === 1 && cities[0]!.count === clinics.length ? cities[0]!.city : '')
  const { rows, relaxed } = pickRelaxed({
    clinics, preset: nearWaiting ? null : preset, topic, topicLabel, city: pickCity, lang, free, district,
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
    // Пустое поле — не «Не поняли», а подборка по выбранным кнопкам (или лучшие клиники города)
    if (!text.trim()) {
      setMatch(undefined)
      reveal()
      return
    }
    const m = matchConcern(text)
    applyMatch(m)
    if (m || preset || topic) reveal()
  }
  const askAi = async (words = text) => {
    setAiState('asking')
    try {
      // Текст — только в теле запроса (не в адресе) и только по кнопке; сервер его не хранит
      const response = await fetch('/web/concern', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Dental-Web': '1' },
        body: JSON.stringify({ text: words.slice(0, 300) }) })
      const data = response.ok ? (await response.json()) as ConcernAnswer : null
      const answer = data?.topic ? { topic: data.topic, urgent: data.urgent, kids: data.kids } : null
      if (!answer) setAiState('failed')
      else if (bar) {
        setAsked({ said: words, match: answer })
        setAiState('idle')
      } else applyMatch(answer)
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
    setOpen(false)
    near.off()
    if (heard) bar?.clear()
  }
  const matched = heard ?? (match && match !== 'none' ? match : null)
  const busy = preset || topic
  const showList = Boolean(busy || matched || open)
  const presetName = preset ? p.presets[preset] : ''
  const whereCity = cityIn(pickCity, lang)
  const relaxText = ((r: Relaxed | null): string | null => {
    switch (r) {
      case 'preset': return preset === 'cheap' && topic ? t.noPrice : t.relax.preset(presetName, whereCity)
      case 'topic': return t.relax.topic(topicLabel ?? '', whereCity)
      case 'both': return t.relax.both(topicLabel ?? '', presetName, whereCity)
      case 'city': return t.relax.city(whereCity)
      default: return null
    }
  })(relaxed)
  // Что выбрано — строкой над подборкой: после прокрутки видно, под что она
  const chosen = [topicLabel, preset && presetName].filter(Boolean).join(' · ')
  const bookUrl = (c: DirectoryClinic, slot: FreeSlot | null) => (preset === 'today' && slot?.bookingUrl) || c.bookingUrl || c.ownBookingUrl || `${c.pageUrl}#book`

  // Подборка — странице со своим списком: только когда что-то поменялось (ключ); последняя версия — в ref (пишем в эффекте)
  const hostPick: PickState | null = host ? {
    active: Boolean(busy || matched), chosen: chosen || (matched ? label(matched.topic, lang) : ''), relaxText, otherCities: relaxed === 'city', reset,
    heard: Boolean(heard),
    rows: rows.map(({ c, reasons, free: slot }) => ({ c, reasons, book: bookUrl(c, slot) })),
  } : null
  const pickKey = hostPick ? JSON.stringify([hostPick.active, hostPick.chosen, relaxText, hostPick.otherCities, hostPick.heard,
    hostPick.rows.map((r) => [r.c.pageUrl, r.book, r.reasons.map((x) => x.text)])]) : ''
  const latestPick = useRef<PickState | null>(null)
  useEffect(() => { latestPick.current = hostPick })
  const onPick = host?.onPick
  useEffect(() => {
    if (onPick && latestPick.current) onPick(latestPick.current)
  }, [pickKey, onPick])

  const pickTopic = (slug: string) => {
    setTopic(topic === slug ? null : slug)
    setShown(ROWS_SHOWN)
    // Нажали услугу, понятую по словам из поиска, — убираем и слова, иначе она останется нажатой
    if (heardTopic === slug) bar?.clear()
    else if (!bar && topic !== slug) nudge(presetsRef)
  }
  const topicButtons = visibleTopics.map((slug) => (
    <button key={slug} type="button" aria-pressed={topic === slug} onClick={() => pickTopic(slug)}>{label(slug, lang)}</button>
  ))
  const presetButton = (k: PresetKey) => {
    // На главной «Ближе всего» — тот же выключатель, что «Где я» на карте: ближе — выше в любом списке, подборка для этого не нужна
    const on = bar && k === 'near' ? near.state.status === 'on' : preset === k
    const press = () => {
      if (bar && k === 'near') return void near.toggle()
      if (!bar && !on) nudge(barRef)
      choose(k)
    }
    return (
      <button key={k} type="button" aria-pressed={on} aria-busy={k === 'near' && near.state.status === 'asking'} onClick={press}>
        <LineIcon name={PRESET_ICON[k]} size={18} />{k === 'near' && near.state.status === 'asking' ? t.nearAsking : p.presets[k]}
        {bar && k === 'today' && free.size > 0 && <span className="count num">{free.size}</span>}
      </button>
    )
  }
  const nearNotes = !bar && preset === 'near' && (
    <>
      {near.state.status === 'on' && <p className="finder-fine" role="status">{t.nearHint}</p>}
      {near.state.status === 'denied' && (
        <label className="finder-district">
          <span>{t.nearDenied}</span>
          <input type="text" value={district} placeholder={t.districtPh} autoComplete="off" onChange={(e) => setDistrict(e.target.value)} />
        </label>
      )}
    </>
  )
  const looks = matched && (
    <div className="finder-answer" role="status">
      <p><span>{t.looks}</span> <strong>{label(matched.topic, lang)}</strong>{matched.kids && matched.topic !== 'detskiy-stomatolog' ? ` · ${p.presets.kids.toLowerCase()}` : ''}</p>
      {matched.urgent && available.includes('today') && preset !== 'today' && (
        <p>{t.urgent} <button type="button" className="finder-link" onClick={() => choose('today')}>{t.showToday} →</button></p>
      )}
      <p className="finder-fine">{t.notDiagnosis}</p>
    </div>
  )
  const cheapest = current && spread && (
    <Cheapest spread={spread} lang={lang} date={todayIn()} brief={Boolean(bar)}
      what={lang !== 'ru' ? label(current.slug, lang).toLowerCase() : current.genitive}
      where={city ? cityIn(city, lang) : current.cities.length === 1 ? where : ''}
      compareUrl={citySpread && current.cities.length > 1 ? `${current.url}/${citySpread.slug}` : current.url} />
  )

  if (bar) {
    // Телефон — каждый ряд в одну строку с прокруткой, поэтому кнопки все; компьютер — сначала главные, остальные по «Ещё»
    const first = roomy ? BAR_TOPICS_WIDE : BAR_TOPICS
    const topicRow = wide && !allTopics ? topicButtons.slice(0, first) : topicButtons
    if (topic && wide && !allTopics) {
      const at = visibleTopics.indexOf(topic)
      if (at >= first) topicRow.splice(first - 1, 1, topicButtons[at]!)
    }
    const presets = BAR_PRESETS.filter((k) => available.includes(k) || (k === 'near' && hasPoints))
    const presetRow = wide && !allPresets ? presets.filter((k, i) => i < BAR_PRESETS_SHOWN || k === preset) : presets
    const more = (open: boolean, left: number, name: string, toggle: () => void) => left > 0 && wide && (
      <button type="button" className="finder-more" aria-expanded={open} aria-label={`${name}: ${open ? t.lessTopics : t.barMore}`} onClick={toggle}>
        {open ? t.lessTopics : `${t.barMore} · ${left}`}
      </button>
    )
    return (
      <div className="finder is-bar">
        {topicChips.length > 0 && (
          <div className="finder-line finder-chips" role="group" aria-label={t.service}>
            {topicRow}
            {more(allTopics, topicChips.length - (allTopics ? 0 : topicRow.length), t.service, () => setAllTopics(!allTopics))}
          </div>
        )}
        {presets.length > 0 && (
          <div className="finder-line finder-presets" role="group" aria-label={t.presets}>
            {presetRow.map(presetButton)}
            {more(allPresets, presets.length - (allPresets ? 0 : presetRow.length), t.presets, () => setAllPresets(!allPresets))}
          </div>
        )}
        {near.state.status === 'on' && <p className="finder-fine" role="status">{t.nearHint}</p>}
        {near.state.status === 'denied' && <p className="finder-fine" role="status">{t.nearOff}</p>}
        {looks}
        {said && !heard && ai && (
          <div className="finder-answer" role="status">
            {aiState === 'failed' ? <p>{t.aiFailed}</p> : (
              <p><button type="button" className="finder-link" disabled={aiState === 'asking'} onClick={() => void askAi(said)}>
                ✨ {aiState === 'asking' ? t.aiAsking : t.askAi}</button> <span className="finder-fine">{t.aiNote} {t.notDiagnosis}</span></p>
            )}
          </div>
        )}
        {cheapest}
      </div>
    )
  }

  return (
    <section className="finder" aria-labelledby="finder-title">
      <div className="finder-glow" aria-hidden="true"><i /><i /><i /></div>
      <div className="finder-panel">
        <header className="finder-head">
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
          <p className="finder-one-city"><LineIcon name="pin" size={18} />{cityName(cities[0]!.city, lang)}</p>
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
              <button key={ex} type="button" onClick={() => { setText(ex); const m = matchConcern(ex); applyMatch(m); if (m) reveal() }}>{ex}</button>
            ))}
          </div>
          {looks}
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
              {topicButtons}
              {topicChips.length > TOPICS_SHOWN && (
                <button type="button" className="finder-more" aria-expanded={allTopics} onClick={() => setAllTopics(!allTopics)}>
                  {allTopics ? t.lessTopics : `${t.moreTopics} · ${topicChips.length - TOPICS_SHOWN}`}
                </button>
              )}
            </div>
          </div>
        )}

        <div className="finder-row" ref={presetsRef}>
          <span className="finder-label" id="finder-presets">{t.presets}</span>
          <div className="finder-presets" role="group" aria-labelledby="finder-presets">
            {available.map(presetButton)}
            {busy && <button type="button" className="finder-reset" onClick={reset}>{t.reset}</button>}
          </div>
        </div>
        {nearNotes}

        {/* Ответ сразу под кнопками: число меняется с каждым нажатием, кнопка ведёт к карточкам (телефон: прилипает снизу) */}
        <div className="finder-bar" ref={barRef}>
          <p className="finder-bar-count" aria-live="polite">
            {showList || !rows.length ? t.found(rows.length, relaxed === 'city' ? cityIn('', lang) : whereCity) : t.total(rows.length, whereCity)}
          </p>
          {rows.length > 0 && <button type="button" className="finder-show" onClick={reveal}>{t.show(rows.length)}</button>}
        </div>

        {showList && !host && (
          <div className="finder-results" ref={resultsRef} tabIndex={-1} aria-labelledby="finder-count">
            <p className="finder-count" id="finder-count">
              {rows.length ? t.results(rows.length) : t.none}{chosen && <span className="finder-chosen"> · {chosen}</span>}
            </p>
            {relaxText && <p className="finder-relaxed">{relaxText}</p>}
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
                      {c.address && <p className="finder-address">{relaxed === 'city' && c.city ? `${cityName(c.city, lang)}, ` : ''}{c.address}</p>}
                    </div>
                    <div className="finder-card-actions">
                      <a className="finder-book" href={bookUrl(c, slot)}>{t.book}</a>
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

        {cheapest}
      </div>
    </section>
  )
}

/** Значок у кнопки — узнать с одного взгляда; линейные, как в приложении пациента (2026-12-27). */
const PRESET_ICON: Record<PresetKey, LineIconName> = {
  cheap: 'tag', rating: 'star', near: 'pin', today: 'clock', evening: 'moon', weekend: 'calendar', installments: 'wallet', kids: 'family', ky: 'globe', en: 'globe',
}
