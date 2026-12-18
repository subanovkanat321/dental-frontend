import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useId, useState, type ChangeEvent, type FormEvent, type ReactNode } from 'react'

import { api, ApiError, unwrap, upload, type Schemas } from '../api/client'
import { Loading, Spinner } from '../layout/Loading'
import { SaveBar } from '../layout/SaveBar'
import { AMENITIES, autoAbout, FAQ_TEMPLATES, nextVariant, siteAbout, siteColorClass, yearsSince, yearsWord, type Amenity } from '../lib/clinicSite'
import { useDirty } from '../lib/unsaved'
import { resizePhoto } from '../medical/thumb'
import { useMe } from '../api/me'
import { openClinic } from '../lib/route'
import { channelLink } from '../lib/channels'
import { QrBlock } from './BookingLinks'
import { ClinicAwardsEditor } from './ClinicAwardsEditor'
import { Chapter } from './Chapters'
import { revealChapterOf, useChapters } from './chaptersContext'
import { plural } from '../lib/plural'
import './clinicSite.css'

type Profile = Schemas['ClinicProfile']
type Photo = Schemas['ClinicPhotosPhoto']
type Faq = Schemas['ClinicProfileFaq']
/**
 * Стандартные тексты сайта (по-русски, с сервера): слоган, «О клинике» и вопросы, выбранные для клиники, и все 4 варианта слогана
 * и «О клинике» — для «Другой вариант». Бэкенд без вариантов — «О клинике» автотекстом, вариантов нет.
 */
type Standard = { slogan: string; about: string | null; faq: Faq[]; slogans: string[]; abouts: string[] }

const MAX_FAQ = 10
const MAX_PHOTOS = 8

/**
 * «О клинике» → страница клиники как её собственный сайт (V291 бэкенда): что есть в клинике, слоган, «Работаем с года»,
 * «О клинике», ориентир, бренды имплантов, частые вопросы и фото помещений. Своё «Сохранить» (адрес /api/clinic/profile),
 * отдельно от формы контактов выше. Меняет руководитель; остальные смотрят.
 */
export function ClinicSiteSettings({ canEdit, page, code }: { canEdit: boolean; page: string | null; code: string | null }) {
  const profile = useQuery({ queryKey: ['clinic-profile'], queryFn: () => unwrap(api.GET('/api/clinic/profile')) })
  // Стандартные тексты — из того же ответа, что видят пациенты (GET /web/clinic, кэш общий с «Мой сайт»)
  const site = useQuery({
    queryKey: ['clinic-site', code],
    queryFn: () => unwrap(api.GET('/web/clinic', { params: { query: { code: code! } } })),
    enabled: Boolean(code),
  })
  const d = site.data
  const std = d?.defaults
  const standard: Standard | null = d && std ? {
    slogan: std.ru.slogan, about: std.ru.about || autoAbout(d, 'ru'), faq: std.ru.faq,
    slogans: std.ru.slogans ?? [], abouts: std.ru.abouts ?? [],
  } : null
  // Сводки в заголовках глав — из тех же запросов, что и сами блоки (кэш общий)
  const photos = useQuery({ queryKey: ['clinic-photos'], queryFn: () => unwrap(api.GET('/api/clinic/photos')) })
  const awards = useQuery({ queryKey: ['clinic-awards'], queryFn: () => unwrap(api.GET('/api/clinic/awards')) })
  const logo = Boolean(useMe().data?.clinic?.logoUrl)
  const percent = d ? sitePercent(siteSteps(d)) : null
  const nPhotos = photos.data?.length ?? 0
  const nAwards = awards.data?.length ?? 0
  const mySite = code ? <MySite code={code} /> : null
  return (
    <>
      {profile.isPending || (code && site.isPending) ? <Chapter id="site"><Loading /></Chapter> : profile.error ? <Chapter id="site"><p className="error">{profile.error.message}</p></Chapter>
        // Профиль или стандартные тексты сменились (сохранили «Только детская») — форма заново, с новыми стандартными текстами
        : <ProfileForm key={`${profile.data.audience ?? 'MIXED'}:${standard?.slogan ?? ''}`} saved={profile.data} standard={standard} canEdit={canEdit} page={page}
            mySite={mySite} percent={percent} />}
      <Chapter id="photos" summary={photos.isSuccess && `${nPhotos ? `${nPhotos} фото` : 'нет фото'} · ${logo ? 'логотип есть' : 'без логотипа'}`}>
        <ClinicLogo canEdit={canEdit} />
        <ClinicPhotos canEdit={canEdit} />
      </Chapter>
      <Chapter id="awards" single summary={awards.isSuccess && (nAwards ? `${nAwards} ${plural(nAwards, 'документ', 'документа', 'документов')}` : 'не заполнено')}>
        <ClinicAwardsEditor canEdit={canEdit} doctors={d?.doctors ?? []} />
      </Chapter>
    </>
  )
}

function Group({ id: anchor, title, hint, children }: { id?: string; title: string; hint: ReactNode; children: ReactNode }) {
  const id = useId()
  return (
    <section id={anchor} className="card-block about-card" aria-labelledby={id}>
      <header className="about-card-head">
        <h3 id={id}>{title}</h3>
        <p className="hint">{hint}</p>
      </header>
      {children}
    </section>
  )
}

/** «Стандартный текст — можно изменить» или «Вернуть стандартный» под полем со стандартным значением. */
function StdNote({ std, can, onReset, text = 'Стандартный текст — можно изменить', reset = 'Вернуть стандартный', children }: {
  std: boolean; can: boolean; onReset: () => void; text?: string; reset?: string; children?: ReactNode
}) {
  if (std) return <p className="cs-std" role="note"><span aria-hidden="true">✨</span> {text}</p>
  if (!can) return children ?? null
  return (
    <p className="hint cs-std-reset">{children}{children && ' '}
      <button type="button" className="link" onClick={onReset}>{reset}</button></p>
  )
}

/**
 * «Другой вариант» / «Взять этот текст» под полем: стандартный текст есть в 4 вариантах (сервер выбирает один по коду клиники).
 * Листаем варианты, не трогая поле; «Взять» — кладёт вариант в поле, дальше его можно поправить. Выбранный для сайта вариант
 * остаётся «стандартным» (сервер обновит его при смене адреса или часов), другой — становится своим текстом клиники.
 */
function Variants({ label, variants, current, onTake }: { label: string; variants: string[]; current: string; onTake: (text: string) => void }) {
  const [shown, setShown] = useState(variants.includes(current) ? current : variants[0] ?? '')
  if (variants.length < 2) return null
  const n = variants.indexOf(shown) + 1
  const inField = shown === current
  return (
    <div className="cs-variants" role="group" aria-label={label}>
      <p className="cs-variants-head hint small">
        <span aria-hidden="true">✨</span> Готовый текст · вариант {n} из {variants.length}{inField && ' · сейчас в поле'}
      </p>
      <p className="cs-variant-text">{shown}</p>
      <div className="cs-variants-actions">
        <button type="button" className="chip" onClick={() => setShown(nextVariant(variants, shown))}>↻ Другой вариант</button>
        <button type="button" className="chip cs-variant-take" disabled={inField} onClick={() => onTake(shown)}>Взять этот текст</button>
      </div>
    </div>
  )
}

type SiteColor = NonNullable<Profile['siteColor']>

const SITE_COLORS: { code: SiteColor; title: string; hint: string }[] = [
  { code: 'TEAL', title: 'Бирюзовый', hint: 'Фирменный цвет Tish' },
  { code: 'BLUE', title: 'Синий', hint: 'Классический, как у многих стоматологий' },
  { code: 'KIDS', title: 'Детский', hint: 'Тёплый коралл с мятой — мягко, для детских клиник' },
]

type Audience = NonNullable<Profile['audience']>

const AUDIENCES: { code: Audience; title: string; hint: string }[] = [
  { code: 'MIXED', title: 'Взрослая и детская', hint: 'Лечите всех. На сайте — «Принимаем детей с N лет», если у врачей отмечен возраст детей.' },
  { code: 'KIDS', title: 'Только детская', hint: 'Сайт говорит с родителями: свои тексты и вопросы, «Первый визит — знакомство». В записи — имя и возраст ребёнка.' },
  { code: 'ADULTS', title: 'Только взрослая', hint: 'О детях на сайте и в записи ни слова: нет причины «Ребёнку» и детских подсказок в прайсе.' },
]

/**
 * «Профиль клиники» (V310 бэкенда): переключатель из трёх — от него стандартные тексты сайта, причины записи, анкета
 * и подсказки прайса. Под переключателем — что изменится для выбранного. Сохраняется вместе с формой.
 */
function AudiencePicker({ value, onChange, color, onKidsColor }: {
  value: Audience; onChange: (a: Audience) => void; color: SiteColor; onKidsColor: () => void
}) {
  const hint = AUDIENCES.find((a) => a.code === value)!.hint
  return (
    <fieldset id="cs-field-audience" className="about-row cs-audience">
      <legend>Профиль клиники</legend>
      <div className="cs-segmented">
        {AUDIENCES.map((a) => (
          <label key={a.code} className={value === a.code ? 'on' : undefined}>
            <input type="radio" name="audience" value={a.code} checked={value === a.code} onChange={() => onChange(a.code)} />
            {a.title}
          </label>
        ))}
      </div>
      <p className="hint" aria-live="polite">{hint}</p>
      {value === 'KIDS' && color !== 'KIDS' && (
        <p className="hint cs-audience-color">Детской клинике подойдёт цвет сайта «Детский».{' '}
          <button type="button" className="link" onClick={onKidsColor}>Взять детский цвет</button></p>
      )}
    </fieldset>
  )
}

/**
 * «Цвет сайта» (V304 бэкенда): две карточки с живым образцом — кнопка «Записаться», бейдж и шапка формы записи в цветах сайта
 * (те же токены, что на странице клиники: классы site-color-blue и site-color-kids). Сохраняется вместе с формой.
 */
function SiteColorPicker({ value, onChange }: { value: SiteColor; onChange: (c: SiteColor) => void }) {
  return (
    <fieldset id="cs-field-siteColor" className="about-row cs-colors">
      <legend>Цвет сайта</legend>
      <div className="cs-color-options">
        {SITE_COLORS.map((c) => (
          <label key={c.code} className={`cs-color${value === c.code ? ' on' : ''} ${c.code === 'TEAL' ? 'site-color-teal' : siteColorClass(c.code)}`}>
            <input type="radio" name="siteColor" value={c.code} checked={value === c.code} onChange={() => onChange(c.code)} />
            <span className="cs-color-preview" aria-hidden="true">
              <span className="cs-color-head"><i />Запись</span>
              <span className="cs-color-body">
                <span className="cs-color-chip">✓ Проверена</span>
                <span className="cs-color-btn">Записаться</span>
              </span>
            </span>
            <span className="cs-color-name"><strong>{c.title}</strong><span className="hint small">{c.hint}</span></span>
          </label>
        ))}
      </div>
      <p className="hint">Кнопки, бейджи, форма записи и фон сайта клиники. Тексты и разделы не меняются.</p>
    </fieldset>
  )
}

function ProfileForm({ saved, standard, canEdit, page, mySite, percent }: {
  saved: Profile; standard: Standard | null; canEdit: boolean; page: string | null
  /** «Мой сайт» — сверху главы «Сайт клиники» */
  mySite: ReactNode
  /** «Сайт заполнен на N%» — в заголовок главы */
  percent: number | null
}) {
  const client = useQueryClient()
  const chapters = useChapters()
  // Своё не написано (null) и не убрано нарочно — в поле стандартный текст, его можно поправить (V294 бэкенда)
  const sloganStd = Boolean(standard) && !saved.slogan && !saved.sloganHidden
  const aboutStd = Boolean(standard?.about) && !saved.about
  const faqStd = Boolean(standard) && saved.faq.length === 0 && !saved.faqHidden
  const [f, setF] = useState({
    amenities: saved.amenities, implantBrands: saved.implantBrands ?? '', landmark: saved.landmark ?? '',
    slogan: saved.slogan ?? (sloganStd ? standard!.slogan : ''), sloganStd,
    foundedYear: saved.foundedYear ? String(saved.foundedYear) : '',
    about: saved.about ?? (aboutStd ? standard!.about! : ''), aboutStd,
    faq: faqStd ? standard!.faq : saved.faq, faqStd,
    siteColor: saved.siteColor ?? 'TEAL',
    audience: saved.audience ?? 'MIXED',
    ownBookingUrl: saved.ownBookingUrl ?? '',
  })
  const { dirty, commit } = useDirty(f)
  const faqOwn = f.faq.filter((x) => x.q.trim() || x.a.trim())
  const save = useMutation<Profile, ApiError>({
    // Стандартное не сохраняем текстом — пусто: сервер подставит стандарт и обновит его, когда поменяются данные клиники.
    // Своё стёрли до пусто — «не показывать» (нет стандартных текстов — оставляем как было)
    mutationFn: () => unwrap(api.PUT('/api/clinic/profile', {
      body: {
        amenities: f.amenities, implantBrands: f.implantBrands, landmark: f.landmark,
        foundedYear: f.foundedYear ? Number(f.foundedYear) : undefined,
        slogan: f.sloganStd ? '' : f.slogan,
        sloganHidden: !f.sloganStd && !f.slogan.trim() && (Boolean(standard) || Boolean(saved.sloganHidden)),
        about: f.aboutStd ? '' : f.about,
        faq: f.faqStd ? [] : faqOwn,
        faqHidden: !f.faqStd && faqOwn.length === 0 && (Boolean(standard) || Boolean(saved.faqHidden)),
        siteColor: f.siteColor,
        audience: f.audience,
        // Пусто — убрать: пациенты снова записываются в Tish
        ownBookingUrl: f.ownBookingUrl.trim(),
      },
    })),
    // Ошибка в свёрнутой главе — раскрыть её, чтобы было видно поле
    onError: (e) => chapters.reveal(e.fieldErrors.faq ? 'faq' : 'site'),
    onSuccess: (p) => {
      commit()
      client.setQueryData(['clinic-profile'], p)
      void client.invalidateQueries({ queryKey: ['clinic-site'] })
    },
  })
  const set = (patch: Partial<typeof f>) => {
    save.reset()
    setF({ ...f, ...patch })
  }
  const toggle = (code: Amenity) => set({
    amenities: AMENITIES.map((a) => a.code).filter((c) => (c === code ? !f.amenities.includes(c) : f.amenities.includes(c))),
  })
  // Любая правка списка делает его своим: после сохранения стандартные вопросы больше не подставляются
  const setFaq = (i: number, patch: Partial<Faq>) => set({ faq: f.faq.map((x, j) => (j === i ? { ...x, ...patch } : x)), faqStd: false })
  const setFaqList = (faq: Faq[]) => set({ faq, faqStd: false })
  const unusedTemplates = FAQ_TEMPLATES.filter((t) => !f.faq.some((x) => x.q.trim() === t.q))
  const errors = save.error?.fieldErrors ?? {}
  const years = yearsSince(Number(f.foundedYear) || null)
  const submit = (e: FormEvent) => {
    e.preventDefault()
    save.mutate()
  }
  return (
    <form className="about-page clinic-site-form" aria-label="Страница клиники для пациентов" onSubmit={submit}>
      <Chapter id="site" summary={percent != null && `заполнен на ${percent}%`} tone={percent === 100 ? 'done' : undefined}>
      {mySite}
      <fieldset className="about-cards" disabled={!canEdit}>
        <Group title="Страница клиники — как свой сайт" hint={<>Первый экран и «О клинике» на странице для пациентов{page && <> — <a href={page} target="_blank" rel="noopener noreferrer">открыть страницу ›</a></>}.</>}>
          <AudiencePicker value={f.audience} onChange={(audience) => set({ audience })} color={f.siteColor}
            onKidsColor={() => set({ siteColor: 'KIDS' })} />
          {f.audience !== (saved.audience ?? 'MIXED') && (f.sloganStd || f.aboutStd || f.faqStd) && (
            <p className="cs-std" role="note"><span aria-hidden="true">✨</span> Стандартные тексты сменятся на {f.audience === 'KIDS' ? 'детские' : f.audience === 'ADULTS' ? 'тексты для взрослых' : 'тексты для всей семьи'} после сохранения.</p>
          )}
          <div className="about-row">
            <label className="field"><span>Слоган</span>
              <textarea id="cs-field-slogan" className="cs-slogan" rows={2} value={f.slogan} maxLength={120} placeholder={standard?.slogan ?? 'Например: Семейная стоматология у дома'}
                onKeyDown={(e) => { if (e.key === 'Enter') e.preventDefault() }}
                onChange={(e) => set({ slogan: e.target.value.replace(/\s*\n\s*/g, ' '), sloganStd: false })} /></label>
            <p className="hint">Одна строка под названием на первом экране. До 120 символов.</p>
            {standard && <StdNote std={f.sloganStd} can={canEdit} onReset={() => set({ slogan: standard.slogan, sloganStd: true })}>
              {!f.slogan.trim() && 'Пусто — на сайте не будет слогана.'}</StdNote>}
            {standard && canEdit && <Variants label="Варианты слогана" variants={standard.slogans} current={f.slogan}
              onTake={(slogan) => set({ slogan, sloganStd: slogan === standard.slogan })} />}
            {errors.slogan && <p className="error">{errors.slogan}</p>}
          </div>
          <SiteColorPicker value={f.siteColor} onChange={(siteColor) => set({ siteColor })} />
          <div className="about-row">
            <label className="field"><span>Работаем с года</span>
              <input id="cs-field-foundedYear" inputMode="numeric" value={f.foundedYear} maxLength={4} placeholder="2015" onChange={(e) => set({ foundedYear: e.target.value.replace(/\D/g, '') })} /></label>
            {years && <p className="hint">На странице: «{years} {yearsWord(years)} работы»</p>}
            {errors.foundedYear && <p className="error">{errors.foundedYear}</p>}
          </div>
          <div className="about-row">
            <label className="field"><span>О клинике</span>
              <textarea id="cs-field-about" rows={5} maxLength={1000} value={f.about} placeholder={standard?.about ?? 'Кто вы, чем гордитесь, для кого клиника: семьи с детьми, сложное лечение, импланты…'}
                onChange={(e) => set({ about: e.target.value, aboutStd: false })} /></label>
            <p className="hint">{f.about.length} из 1000 символов.</p>
            {standard?.about && <StdNote std={f.aboutStd} can={canEdit} text="Стандартный текст из названия, адреса, врачей и часов клиники — можно изменить"
              onReset={() => set({ about: standard.about!, aboutStd: true })}>{!f.about.trim() && 'Пусто — на сайте будет стандартный текст.'}</StdNote>}
            {standard && canEdit && <Variants label="Варианты текста «О клинике»" variants={standard.abouts} current={f.about}
              onTake={(about) => set({ about, aboutStd: about === standard.about })} />}
            {errors.about && <p className="error">{errors.about}</p>}
          </div>
        </Group>

        <Group title="Что есть в клинике" hint="Бейджи на странице клиники; «Наркоз/седация», «КТ на месте» и «Детская зона» — ещё и фильтры каталога.">
          <div id="cs-field-amenities" className="cs-amenities" role="group" aria-label="Что есть в клинике">
            {AMENITIES.map((a) => (
              <label key={a.code} className={`cs-amenity${f.amenities.includes(a.code) ? ' on' : ''}`}>
                <input type="checkbox" checked={f.amenities.includes(a.code)} onChange={() => toggle(a.code)} />
                <span aria-hidden="true">{a.icon}</span> {a.ru}
              </label>
            ))}
          </div>
          <p className="hint">Цена наркоза: если в «Услугах» есть услуга со словом «наркоз» или «седация», рядом с бейджем будет «от N сом».</p>
          <div className="about-row">
            <label className="field"><span>Бренды имплантов</span>
              <input value={f.implantBrands} maxLength={200} placeholder="Например: Straumann, Nobel, Osstem" onChange={(e) => set({ implantBrands: e.target.value })} /></label>
            {errors.implantBrands && <p className="error">{errors.implantBrands}</p>}
          </div>
          <div className="about-row">
            <label className="field"><span>Как нас найти</span>
              <input id="cs-field-landmark" value={f.landmark} maxLength={120} placeholder="Например: рядом с площадью Победы, вход со двора" onChange={(e) => set({ landmark: e.target.value })} /></label>
            <p className="hint">Ориентир в «Как добраться» на странице. До 120 символов.</p>
            {errors.landmark && <p className="error">{errors.landmark}</p>}
          </div>
        </Group>

        {/* Клиника со своей CRM и онлайн-записью на своём сайте (V439): в каталоге Tish — «Записаться» туда */}
        <Group title="Запись на вашем сайте" hint="Только если у клиники своя программа и онлайн-запись на своём сайте. Обычно поле пустое — пациенты записываются в Tish.">
          <div className="about-row">
            <label className="field"><span>Ссылка на запись</span>
              <input id="cs-field-ownBookingUrl" type="url" inputMode="url" value={f.ownBookingUrl} maxLength={300} placeholder="https://ваша-клиника.kg/zapis"
                onChange={(e) => set({ ownBookingUrl: e.target.value })} /></label>
            {f.ownBookingUrl.trim()
              ? <p className="hint">«Записаться» в каталоге Tish, на вашей странице и у врачей откроет ваш сайт. Запись в Tish и бот для пациентов
                  скроются. В ссылку добавим метку utm_source=tish.kg — в вашей аналитике будет видно пациентов от Tish.</p>
              : <p className="hint">Пусто — пациенты записываются в Tish: на странице клиники, в каталоге и в Telegram.</p>}
            {errors.ownBookingUrl && <p className="error">{errors.ownBookingUrl}</p>}
          </div>
        </Group>
      </fieldset>
      </Chapter>

      <Chapter id="faq" single summary={f.faqStd ? `${f.faq.length} стандартных` : f.faq.length ? `${f.faq.length} ${plural(f.faq.length, 'вопрос', 'вопроса', 'вопросов')}` : 'нет вопросов'}>
      <fieldset className="about-cards" disabled={!canEdit}>
        <Group id="cs-field-faq" title="Частые вопросы" hint={`До ${MAX_FAQ} вопросов с ответами — внизу страницы клиники и в поиске Google.`}>
          {standard && <StdNote std={f.faqStd} can={canEdit} text="Стандартные вопросы — можно изменить, убрать или добавить свои. После сохранения правок список станет вашим"
            reset="Вернуть стандартные вопросы" onReset={() => set({ faq: standard.faq, faqStd: true })}>
            {f.faq.length === 0 && 'Вопросов на сайте не будет.'}</StdNote>}
          {f.faq.map((x, i) => (
            <div key={i} className="cs-faq-item">
              <label className="field"><span>Вопрос {i + 1}</span>
                <input value={x.q} maxLength={150} onChange={(e) => setFaq(i, { q: e.target.value })} /></label>
              <label className="field"><span>Ответ</span>
                <textarea rows={3} maxLength={600} value={x.a} placeholder={FAQ_TEMPLATES.find((t) => t.q === x.q)?.a ?? 'Ответ клиники'}
                  onChange={(e) => setFaq(i, { a: e.target.value })} /></label>
              <button type="button" className="link danger" onClick={() => setFaqList(f.faq.filter((_, j) => j !== i))}>Убрать вопрос</button>
            </div>
          ))}
          {f.faq.length < MAX_FAQ && (
            <div className="cs-faq-add">
              {unusedTemplates.map((t) => (
                <button key={t.q} type="button" className="chip" onClick={() => setFaqList([...f.faq, { q: t.q, a: '' }])}>+ {t.q}</button>
              ))}
              <button type="button" className="chip" onClick={() => setFaqList([...f.faq, { q: '', a: '' }])}>+ Свой вопрос</button>
            </div>
          )}
          {errors.faq && <p className="error">{errors.faq}</p>}
        </Group>
      </fieldset>
      </Chapter>
      {canEdit && <SaveBar dirty={dirty} saving={save.isPending} saved={save.isSuccess} savedText="Страница клиники сохранена" label="Сохранить страницу"
        error={save.error && (Object.values(errors)[0] ?? save.error.message)} />}
    </form>
  )
}

/**
 * «Логотип» (V368): в шапке чека, договора, плана и листа приёма — всего, что печатается и отправляется листом. PNG и WebP
 * до 500 КБ уходят как есть (прозрачный фон не портим), больше — сжимаем до 600 px.
 */
function ClinicLogo({ canEdit }: { canEdit: boolean }) {
  const client = useQueryClient()
  const me = useMe()
  const logo = me.data?.clinic?.logoUrl
  const [error, setError] = useState('')
  const refresh = () => {
    setError('')
    void client.invalidateQueries({ queryKey: ['me'] })
  }
  const fail = (e: unknown) => setError(e instanceof ApiError ? Object.values(e.fieldErrors)[0] ?? e.message : 'Не получилось открыть картинку — выберите другую')
  const add = useMutation<unknown, Error, File>({
    mutationFn: async (file) => {
      const body = new FormData()
      if (file.size <= 500_000 && /^image\/(png|webp|jpeg)$/.test(file.type)) body.append('logo', file, file.name || 'logo')
      else body.append('logo', await resizePhoto(file, 600, 0.9), 'logo.jpg')
      return upload('/api/clinic/logo', body)
    },
    onSuccess: refresh, onError: fail,
  })
  const remove = useMutation<unknown, ApiError>({
    mutationFn: () => unwrap(api.DELETE('/api/clinic/logo')), onSuccess: refresh, onError: fail,
  })
  const pick = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (file) add.mutate(file)
  }
  return (
    <Group id="cs-field-logo" title="Логотип" hint="На сайте клиники — рядом с названием вместо буквы. В документах — в шапке чека, договора, плана лечения, листа приёма.">
      {logo ? <img className="cs-logo" src={logo} alt="Логотип клиники" /> : <p className="hint">Логотипа нет — на сайте первая буква названия, в документах только название, адрес и телефон.</p>}
      {canEdit && (
        <div className="cs-photo-add">
          <label className="btn">
            {add.isPending ? <><Spinner />Загружаем…</> : logo ? '🖼 Заменить логотип' : '🖼 Загрузить логотип'}
            <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" aria-label="Логотип клиники" disabled={add.isPending} onChange={pick} />
          </label>
          {logo && <button type="button" className="btn ghost danger" disabled={remove.isPending} onClick={() => remove.mutate()}>Убрать</button>}
        </div>
      )}
      {error && <p className="error" role="alert">{error}</p>}
    </Group>
  )
}

/**
 * «Фото клиники» (room-тур): до 8 фото помещений с подписью — галерея «Какая она — наша клиника» на странице. Сжимаем как
 * фото врача (JPEG до 1600 px), порядок — стрелками, подпись сохраняется, когда поле теряет фокус.
 */
function ClinicPhotos({ canEdit }: { canEdit: boolean }) {
  const client = useQueryClient()
  const photos = useQuery({ queryKey: ['clinic-photos'], queryFn: () => unwrap(api.GET('/api/clinic/photos')) })
  const [caption, setCaption] = useState('')
  const [error, setError] = useState('')
  const done = (list: Photo[]) => {
    setError('')
    client.setQueryData(['clinic-photos'], list)
  }
  const fail = (e: unknown) => setError(e instanceof ApiError ? Object.values(e.fieldErrors)[0] ?? e.message : 'Не получилось открыть фото — выберите другое')
  const add = useMutation<Photo[], Error, File>({
    mutationFn: async (file) => {
      const body = new FormData()
      body.append('photo', await resizePhoto(file, 1600, 0.82), 'room.jpg')
      if (caption.trim()) body.append('caption', caption.trim())
      return upload<Photo[]>('/api/clinic/photos', body)
    },
    onSuccess: (list) => {
      setCaption('')
      done(list)
    },
    onError: fail,
  })
  const order = useMutation<Photo[], ApiError, number[]>({
    mutationFn: (ids) => unwrap(api.PUT('/api/clinic/photos/order', { body: { ids } })), onSuccess: done, onError: fail,
  })
  const rename = useMutation<Photo[], ApiError, { id: number; caption: string }>({
    mutationFn: ({ id, caption: text }) => unwrap(api.PUT('/api/clinic/photos/{id}', { params: { path: { id } }, body: { caption: text } })),
    onSuccess: done, onError: fail,
  })
  const remove = useMutation<Photo[], ApiError, number>({
    mutationFn: (id) => unwrap(api.DELETE('/api/clinic/photos/{id}', { params: { path: { id } } })), onSuccess: done, onError: fail,
  })
  const list = photos.data ?? []
  const inputId = useId()
  const move = (i: number, d: -1 | 1) => {
    const ids = list.map((p) => p.id)
    const [id] = ids.splice(i, 1)
    ids.splice(i + d, 0, id!)
    order.mutate(ids)
  }
  const pick = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (file) add.mutate(file)
  }
  return (
    <Group id="cs-field-photos" title="Фото клиники" hint="До 8 фото холла и кабинетов — галерея «Какая она — наша клиника» на странице.">
      <p className="tone-wait cs-photo-rule">📷 Только помещения: без пациентов и их лиц. Сотрудников — только с их согласия.</p>
      {photos.isPending && <Loading />}
      {photos.isSuccess && list.length === 0 && (
        <p className="cs-sample-hint" role="note">🖼 Сейчас на сайте фото-примеры — {canEdit
          ? <label htmlFor={inputId} className="link">загрузите свои</label> : 'загрузите свои'}. Как только появится хоть одно своё фото,
          примеры уйдут с сайта (вместе со своими их не показываем).</p>
      )}
      {list.length > 0 && (
        <ol className="cs-photos">
          {list.map((p, i) => (
            <li key={p.id} className="cs-photo">
              <img src={p.url} alt={p.caption ?? `Фото ${i + 1}`} loading="lazy" />
              <input className="cs-photo-caption" aria-label={`Подпись фото ${i + 1}`} defaultValue={p.caption ?? ''} maxLength={60} placeholder="Подпись: Холл" disabled={!canEdit}
                onBlur={(e) => { if ((e.target.value.trim() || null) !== (p.caption ?? null)) rename.mutate({ id: p.id, caption: e.target.value }) }} />
              {canEdit && (
                <div className="cs-photo-actions">
                  <button type="button" className="btn ghost cs-move" aria-label={`Фото ${i + 1} раньше`} disabled={i === 0 || order.isPending} onClick={() => move(i, -1)}>←</button>
                  <button type="button" className="btn ghost cs-move" aria-label={`Фото ${i + 1} позже`} disabled={i === list.length - 1 || order.isPending} onClick={() => move(i, 1)}>→</button>
                  <button type="button" className="btn ghost danger" aria-label={`Удалить фото ${i + 1}`} disabled={remove.isPending} onClick={() => remove.mutate(p.id)}>Удалить</button>
                </div>
              )}
            </li>
          ))}
        </ol>
      )}
      {canEdit && list.length < MAX_PHOTOS && (
        <div className="cs-photo-add">
          <label className="field"><span>Подпись нового фото</span>
            <input value={caption} maxLength={60} placeholder="Холл, Кабинет 1, Рентген" onChange={(e) => setCaption(e.target.value)} /></label>
          <label className="btn">
            {add.isPending ? <><Spinner />Загружаем…</> : '📷 Добавить фото'}
            <input id={inputId} type="file" accept="image/*" className="sr-only" aria-label="Фото клиники" disabled={add.isPending} onChange={pick} />
          </label>
          <span className="hint">{list.length} из {MAX_PHOTOS}</span>
        </div>
      )}
      {error && <p className="error" role="alert">{error}</p>}
    </Group>
  )
}

/** Пункт «Сайт заполнен на N%»; soft — заполнено базово (стандартным текстом): в процент идёт, но в советах остаётся. */
type Step = { title: string; done: boolean; go: () => void; count?: string; soft?: string }

/** Перейти к полю на этой странице: прокрутить и поставить курсор. */
function focusField(id: string) {
  const el = document.getElementById(id)
  // Поле в свёрнутой главе — сначала раскрыть её
  revealChapterOf(el)
  el?.scrollIntoView?.({ block: 'center', behavior: 'smooth' })
  const target = el?.matches('input, textarea') ? el : el?.querySelector<HTMLElement>('input, textarea, button')
  target?.focus({ preventScroll: true })
}

/** Пункты «Сайт заполнен на N%» — по тому, что видят пациенты (GET /web/clinic); их же процент — в заголовке главы «Сайт клиники». */
function siteSteps(d: Schemas['ClinicPageControllerPage']): Step[] {
  const steps: Step[] = []
  const p = d.profile
  const photos = d.photos?.length ?? 0
  const doctors = d.doctors.length
  const withPhoto = d.doctors.filter((x) => x.photoUrl).length
  const withSpecialty = d.doctors.filter((x) => x.specialty).length
  const noPrice = d.services.filter((x) => x.priceSom == null).length
  const std = d.defaults
  const about = Boolean(p?.about) || Boolean(std?.about && siteAbout(d, 'ru'))
  steps.push(
    { title: 'Слоган', done: Boolean(p?.slogan), go: () => focusField('cs-field-slogan'),
      soft: std?.slogan ? 'Напишите свой слоган (сейчас стандартный)' : undefined },
    { title: 'Текст «О клинике»', done: about, go: () => focusField('cs-field-about'),
      soft: std?.about && about ? 'Расскажите о клинике своими словами (сейчас стандартный текст)' : undefined },
    { title: 'Что есть в клинике', done: Boolean(p?.amenities.length), go: () => focusField('cs-field-amenities') },
    { title: 'Фото клиники', count: `${photos} из 8`, done: photos >= 3, go: () => focusField('cs-field-photos') },
    { title: 'Частые вопросы', count: `${p?.faq.length ?? 0}`, done: (p?.faq.length ?? 0) >= 3, go: () => focusField('cs-field-faq'),
      soft: std?.faq ? 'Добавьте свои вопросы — о ценах, рассрочке, детях (сейчас стандартные)' : undefined },
    { title: 'Работаем с года', done: Boolean(p?.foundedYear), go: () => focusField('cs-field-foundedYear') },
    { title: 'Ориентир «Как нас найти»', done: Boolean(p?.landmark), go: () => focusField('cs-field-landmark') },
    { title: 'Точка на карте', done: d.lat != null, go: () => focusField('about-mapPoint') },
  )
  if (doctors) {
    steps.push(
      { title: 'Фото врачей', count: `${withPhoto} из ${doctors}`, done: withPhoto === doctors, go: () => openClinic('staff') },
      { title: 'Профиль врачей на сайте', count: `${withSpecialty} из ${doctors}`, done: withSpecialty === doctors, go: () => openClinic('staff') },
    )
  }
  if (d.services.length) {
    steps.push({ title: noPrice ? `Цены у ${noPrice} ${noPrice === 1 ? 'услуги' : 'услуг'}` : 'Цены у услуг', done: noPrice === 0, go: () => openClinic('services') })
  }
  return steps
}

function sitePercent(steps: Step[]): number {
  return steps.length ? Math.round((steps.filter((x) => x.done).length / steps.length) * 100) : 0
}

/**
 * «Мой сайт»: страница клиники /c/<код> — её собственный сайт, откуда пациенты записываются. Ссылка (короткая tish.kg/<код>),
 * «Открыть», «Скопировать», QR для ресепшн и Instagram и «Сайт заполнен на N%» — чего не хватает, ссылками в нужное место
 * CRM. Считаем по тому же, что видят пациенты (GET /web/clinic), — без отдельной логики на сервере.
 */
export function MySite({ code }: { code: string }) {
  const site = useQuery({
    queryKey: ['clinic-site', code],
    queryFn: () => unwrap(api.GET('/web/clinic', { params: { query: { code } } })),
  })
  const [copied, setCopied] = useState<boolean | null>(null)
  const origin = window.location.origin
  const url = `${origin}/c/${code}`
  const short = `${window.location.host}/${code}`
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`${origin}/${code}`)
      setCopied(true)
    } catch {
      setCopied(false)
    }
  }
  const d = site.data
  const steps = d ? siteSteps(d) : []
  const percent = sitePercent(steps)
  const todo = steps.filter((x) => !x.done)
  const better = steps.filter((x) => x.done && x.soft)
  return (
    <section id="my-site" className="card-block about-card my-site" aria-labelledby="my-site-title">
      <header className="about-card-head">
        <h3 id="my-site-title">Мой сайт</h3>
        <p className="hint">Страница клиники в Tish — ваш сайт: пациенты смотрят врачей, цены, фото и записываются онлайн. Дайте ссылку в Instagram,
          2ГИС и WhatsApp, QR — на ресепшн.</p>
      </header>
      <div className="my-site-link">
        <a href={url} target="_blank" rel="noopener noreferrer" className="my-site-url">{short}</a>
        <div className="actions">
          <a className="btn primary small" href={url} target="_blank" rel="noopener noreferrer">Открыть сайт</a>
          <button type="button" className="btn small" onClick={() => void copy()}>Скопировать адрес сайта</button>
        </div>
        {copied === true && <p className="tone-ok small" role="status">Ссылка {short} скопирована</p>}
        {copied === false && <p className="hint small" role="status">Скопировать не получилось — нажмите на ссылку и удерживайте, затем «Копировать»</p>}
      </div>
      {site.isPending && <Loading />}
      {d && <SampleNotice d={d} />}
      {d && (
        <div className="my-site-ready">
          <p className="my-site-percent"><b>Сайт заполнен на {percent}%</b>{todo.length === 0 && (better.length ? ' — базово готово' : ' — всё готово 🎉')}</p>
          <div className="my-site-bar" role="progressbar" aria-label="Сайт заполнен" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}>
            <span style={{ width: `${percent}%` }} />
          </div>
          {todo.length > 0 && (
            <>
              <p className="hint small">Добавьте:</p>
              <ul className="my-site-todo">
                {todo.map((x) => (
                  <li key={x.title}><button type="button" className="link" onClick={x.go}>{x.title}{x.count && <span className="hint small"> ({x.count})</span>}</button></li>
                ))}
              </ul>
            </>
          )}
          {better.length > 0 && (
            <>
              <p className="hint small">Стандартные тексты уже на сайте — сделайте их своими:</p>
              <ul className="my-site-todo soft">
                {better.map((x) => <li key={x.title}><button type="button" className="link" onClick={x.go}>{x.soft}</button></li>)}
              </ul>
            </>
          )}
        </div>
      )}
      <details className="my-site-qr">
        <summary>QR-код сайта для печати</summary>
        <QrBlock link={channelLink(origin, code, 'qr')} />
      </details>
    </section>
  )
}

/**
 * «Мой сайт»: где на сайте сейчас фото-примеры (своих фото клиники нет — lib/samplePhotos) и рисунки вместо фото врачей
 * (lib/DoctorArt) — со ссылкой, где загрузить свои. Всё своё — блока нет.
 */
function SampleNotice({ d }: { d: { photos?: unknown[]; doctors: { photoUrl?: string }[] } }) {
  const noPhotos = !d.photos?.length
  const drawn = d.doctors.filter((x) => !x.photoUrl).length
  if (!noPhotos && !drawn) return null
  return (
    <div className="my-site-samples" role="note">
      {noPhotos && (
        <p><b>Сейчас на сайте фото-примеры — загрузите свои.</b> Первый экран, «О клинике» и галерея показывают общие фото стоматологии с
          плашкой «Фото-пример». <button type="button" className="link" onClick={() => focusField('cs-field-photos')}>Загрузить фото клиники</button></p>
      )}
      {drawn > 0 && (
        <p><b>{drawn === d.doctors.length && drawn > 1 ? 'У всех врачей' : `У ${drawn} ${drawn % 10 === 1 && drawn % 100 !== 11 ? 'врача' : 'врачей'}`} на сайте рисунок вместо фото.</b>{' '}
          <button type="button" className="link" onClick={() => openClinic('staff')}>Загрузить фото врачей</button></p>
      )}
    </div>
  )
}
