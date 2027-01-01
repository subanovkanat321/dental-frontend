import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { api, unwrap, type ApiError } from '../../api/client'
import { EmptyState } from '../../layout/EmptyState'
import { LineIcon } from '../../layout/LineIcon'
import { Loading } from '../../layout/Loading'
import { withCity } from '../../lib/clinicSearch'
import { languagesText, speaksMore } from '../../lib/doctorLanguages'
import { formatPhone, waLink } from '../../lib/phone'
import { haptic, openLink } from '../../lib/telegram'
import { dateOf } from '../../lib/time'
import { ClinicAbout } from '../ClinicAbout'
import { FindScreen } from '../FindScreen'
import { dateYear, whenAt, type T } from '../i18n'
import { OpinionScreen } from '../OpinionScreen'
import { useInClinic, useSmile } from './data'
import { errorText, type Ctx } from './model'
import type { SmileClinic } from './people'
import { PaAction, PaAvatar, PaCard, PaPage, PaRow } from './ui'
import { lower } from './when'

/** «Клиники и врачи»: где лечился — с телефоном и записью, найти врача, вопрос клиникам, новости. */
export function Clinics({ ctx }: { ctx: Ctx }) {
  const { me, t } = ctx
  const smile = useSmile()
  const mine = smile.data?.clinics ?? []
  return (
    <PaPage title={t('paClinics')} sub={t('paClinicsSub')} className="pa-clinics">
      <div className="pa-cols">
        <div className="pa-col">
          {smile.isPending && <Loading text={t('loading')} offlineText={t('offlineWait')} />}
          {smile.error && <p className="error" role="alert">{errorText(t, smile.error, me.clinicContact)}</p>}
          {/* В выбранной клинике ещё не лечился — она всё равно «моя»: сюда записываемся */}
          {!smile.isPending && !mine.some((c) => c.current) && <ClinicContactCard ctx={ctx} book />}
          {mine.length > 0 && <ul className="pa-list" aria-label={t('paMyClinics')}>{mine.map((c) => <MyClinic key={c.clinicId} ctx={ctx} c={c} />)}</ul>}
        </div>
        <div className="pa-col">
          <PaRow icon="search" tone="visits" title={t('paFindDoctor')} hint={t('paFindDoctorHint')} onClick={() => ctx.go({ name: 'find' })} />
          <PaRow icon="chat" tone="care" title={t('paOpinion')} hint={t('paOpinionHint')} onClick={() => ctx.go({ name: 'opinion' })} />
          {(me.doctors ?? []).length > 0 && <PaRow icon="team" tone="family" title={t('doctorsTitle')} hint={clinicName(ctx)} onClick={() => ctx.go({ name: 'doctors' })} />}
          {me.clinic && <PaRow icon="news" tone="treatment" title={t('paNews')} hint={t('paNewsHint')} onClick={() => ctx.go({ name: 'news' })} />}
        </div>
      </div>
    </PaPage>
  )
}

const clinicName = (ctx: Ctx) => ctx.me.clinic?.brandName || ctx.me.clinic?.name || ''

/** Клиника, где лечился: когда был, как связаться, «Записаться» и «О клинике». Другая — сначала выбираем её на сервере. */
function MyClinic({ ctx, c }: { ctx: Ctx; c: SmileClinic }) {
  const { me, t, lang } = ctx
  const open = useInClinic(ctx)
  const last = (c.visits ?? []).reduce<string>((max, v) => (v.startAt && v.startAt > max ? v.startAt : max), '')
  const next = (c.upcoming ?? []).reduce<string>((min, v) => (v.startAt && (!min || v.startAt < min) ? v.startAt : min), '')
  const own = c.current ? me.clinic : undefined
  return (
    <li>
      <article className="pa-card pa-clinic">
        <div className="pa-clinic-head">
          <PaAvatar name={c.name} n={c.clinicId} />
          <div className="pa-row-text">
            <h2>{c.name}</h2>
            {(own?.address ?? c.address) && <span className="pa-hint">{own?.address ?? c.address}</span>}
            <span className="pa-visit-tags">
              {c.current && <span className="pa-tag is-ok">{t('paChosen')}</span>}
              {next ? <span className="pa-tag is-wait">{t('paNextHere', { when: lower(whenAt(lang, next)) })}</span> : last && <span className="pa-tag">{t('paLastHere', { date: dateYear(lang, dateOf(last)) })}</span>}
            </span>
          </div>
        </div>
        <Contacts t={t} phones={own?.phones?.length ? own.phones : c.phones} whatsapp={own?.whatsappPhone ?? c.whatsappPhone} telegram={c.telegram} map={own?.mapUrl} />
        <div className="pa-actions">
          {(c.canBook || c.current) && <button type="button" className="btn primary small" disabled={open.isPending} aria-label={`${t('paBook')}: ${c.name ?? ''}`}
            onClick={() => open.mutate({ clinicId: c.clinicId, here: c.current, to: { name: 'book' } })}>{t('paBook')}</button>}
          {c.code && <button type="button" className="btn small" disabled={open.isPending} aria-label={`${t('paAboutClinic')}: ${c.name ?? ''}`}
            onClick={() => open.mutate({ clinicId: c.clinicId, here: c.current, to: { name: 'clinic' } })}>{t('paAboutClinic')}</button>}
        </div>
        {open.error && <p className="error" role="alert">{errorText(t, open.error, me.clinicContact)}</p>}
      </article>
    </li>
  )
}

/** Связаться: каждый номер — ссылкой «позвонить» с номером на виду (с компьютера его набирают руками), WhatsApp, Telegram, карта. */
function Contacts({ t, phones, whatsapp, telegram, map, other }: {
  t: T; phones?: string[] | null; whatsapp?: string | null; telegram?: string | null; map?: string | null
  /** Телефон из настроек сервера: у клиники своих номеров нет */
  other?: string | null
}) {
  const own = (phones ?? []).map((p) => ({ show: formatPhone(p), tel: `tel:+${p}` }))
  const list = own.length ? own : (other ?? '').split(/[,;]/).map((p) => p.trim()).filter((p) => /\d/.test(p)).map((p) => ({ show: p, tel: `tel:+${p.replace(/\D/g, '')}` }))
  if (!list.length && !whatsapp && !telegram && !map) return null
  return (
    <div className="pa-actions">
      {list.map((p) => <PaAction key={p.tel} icon="phone" href={p.tel} label={`${t('paCall')} ${p.show}`}><span className="num">{p.show}</span></PaAction>)}
      {whatsapp && <PaAction icon="whatsapp" href={waLink(whatsapp, t('paWaHello'))}>WhatsApp</PaAction>}
      {telegram && <PaAction icon="send" href={`https://t.me/${telegram.replace(/^@/, '')}`}>Telegram</PaAction>}
      {map && <PaAction icon="pin" onClick={() => openLink(map)}>{t('route')}</PaAction>}
    </div>
  )
}

/**
 * Выбранная клиника: адрес, телефоны, WhatsApp и карта — на главной, рядом с записью и у приёма. book — с кнопкой «Записаться»;
 * route={false} — «Как добраться» уже есть у приёма на том же экране, второй раз не нужна.
 */
export function ClinicContactCard({ ctx, book = false, route = true }: { ctx: Ctx; book?: boolean; route?: boolean }) {
  const { me, t } = ctx
  const c = me.clinic
  const name = clinicName(ctx)
  if (!name && !me.clinicContact) return null
  return (
    <PaCard title={name || t('paAboutClinic')} label={t('paAboutClinic')} icon="clinics" tone="clinics" className="pa-clinic"
      more={c?.code && <button type="button" className="link" onClick={() => ctx.go({ name: 'clinic' })}>{t('homeDetails')}</button>}>
      {(c?.address || c?.city) && <p className="pa-address"><LineIcon name="pin" size={18} />{withCity(c.address, c.city)}</p>}
      <Contacts t={t} phones={c?.phones} whatsapp={c?.whatsappPhone} map={route ? c?.mapUrl : null} other={me.clinicContact} />
      {book && <div className="pa-actions"><button type="button" className="btn primary small" onClick={() => ctx.go({ name: 'book' })}>{t('paBook')}</button></div>}
    </PaCard>
  )
}

/** В какой клинике записываемся и «другая клиника» — над записью; клиника одна — менять не на что. */
export function ClinicSwitch({ ctx }: { ctx: Ctx }) {
  if (!ctx.me.canChangeClinic) return null
  return (
    <button type="button" className="pa-clinic-switch" onClick={() => ctx.go({ name: 'find' })}>
      <LineIcon name="clinics" size={18} /><strong>{clinicName(ctx)}</strong><span>{ctx.t('otherClinic')}</span><LineIcon name="next" size={16} />
    </button>
  )
}

/**
 * «В какой филиал записаться?» — у клиники с филиалами (ADR 0021 бэкенда) над выбором услуги. Другой филиал — другая
 * клиника Tish со своими врачами и временем: выбираем её на сервере, запись начинается заново в ней.
 */
export function BranchPicker({ ctx }: { ctx: Ctx }) {
  const { me, t } = ctx
  const open = useInClinic(ctx)
  const others = me.branches ?? []
  if (others.length === 0) return null
  // Город — впереди адреса, если в адресе его нет: филиалы бывают в разных городах
  const here = { id: undefined, name: clinicName(ctx), address: withCity(me.clinic?.address, me.clinic?.city) }
  const all = [{ ...here, current: true }, ...others.map((b) => ({ id: b.id, name: b.name ?? '', address: withCity(b.address, b.city), current: false }))]
    .sort((a, b) => a.name.localeCompare(b.name, 'ru'))
  return (
    <fieldset className="pa-branches" disabled={open.isPending}>
      <legend>{t('paBranch')}</legend>
      {all.map((b) => (
        <label key={b.id ?? 'here'} className="pa-branch">
          <input type="radio" name="branch" checked={open.isPending ? open.variables.clinicId === b.id : b.current}
            onChange={() => open.mutate({ clinicId: b.id, here: false, to: { name: 'book' } })} />
          <span><strong>{b.name}</strong>{b.address && <span className="pa-hint">{b.address}</span>}</span>
        </label>
      ))}
      {open.error && <p className="error" role="alert">{errorText(t, open.error, me.clinicContact)}</p>}
    </fieldset>
  )
}

/** «О клинике»: фото, врачи, цены, отзывы — то же, что на её сайте; сверху — как связаться. */
export function Clinic({ ctx }: { ctx: Ctx }) {
  const { me, t, lang } = ctx
  const c = me.clinic
  return (
    <PaPage title={t('clinicTitle')} className="pa-clinic-page" actions={<ClinicSwitch ctx={ctx} />}>
      <ClinicAbout code={c?.code} lang={lang} t={t} onDoctor={(doctorId) => ctx.go({ name: 'book', doctorId })}>
        <section className="pa-card pa-clinic" aria-label={t('paWhere')}>
          {(c?.address || c?.city) && <p className="pa-address"><LineIcon name="pin" size={18} />{withCity(c.address, c.city)}</p>}
          <Contacts t={t} phones={c?.phones} whatsapp={c?.whatsappPhone} map={c?.mapUrl} other={me.clinicContact} />
          <div className="pa-actions">
            <button type="button" className="btn primary" onClick={() => ctx.go({ name: 'book' })}><LineIcon name="calendar" size={18} />{t('paBook')}</button>
            <button type="button" className="btn" onClick={() => ctx.go({ name: 'news' })}>{t('paNews')}</button>
          </div>
        </section>
      </ClinicAbout>
      <Support ctx={ctx} />
    </PaPage>
  )
}

/** «Не получается записаться? Техподдержка» — если платформа её задала. */
export function Support({ ctx }: { ctx: Ctx }) {
  const { t } = ctx
  const c = ctx.me.clinic
  if (!c?.supportUrl && !c?.supportPhone) return null
  return (
    <p className="pa-support">{t('cantBook')}
      <button type="button" className="link" onClick={() => openLink(c.supportUrl || `tel:+${c.supportPhone}`)}>{t('support')}</button>
    </p>
  )
}

/** «Врачи клиники»: фото, специальность, языки приёма, пара слов о себе — и «Записаться» сразу к этому врачу. */
export function Doctors({ ctx }: { ctx: Ctx }) {
  const { me, t, lang } = ctx
  return (
    <PaPage title={t('doctorsTitle')} sub={clinicName(ctx)} actions={<ClinicSwitch ctx={ctx} />}>
      <ul className="pa-doctors">
        {(me.doctors ?? []).map((d, i) => (
          <li key={d.id}>
            <article className="pa-card pa-doctor">
              <PaAvatar name={d.fullName} photoUrl={d.photoUrl} n={i} size="lg" />
              <div className="pa-row-text">
                <h2>{d.fullName}</h2>
                {d.specialty && <span className="pa-doctor-job">{d.specialty}</span>}
                {speaksMore(d.languages) && <span className="pa-hint">{languagesText(d.languages, lang)}</span>}
                {d.about?.trim() && <p className="pa-hint">{d.about.trim()}</p>}
              </div>
              <button type="button" className="btn primary small" aria-label={t('doctorBookTo', { name: d.fullName ?? '' })} onClick={() => ctx.go({ name: 'book', doctorId: d.id })}>{t('doctorBook')}</button>
            </article>
          </li>
        ))}
      </ul>
    </PaPage>
  )
}

/**
 * «Найти врача»: экран — в FindScreen, здесь — переходы. Выбрали клинику (или окно «Свободно сегодня») — она выбирается на
 * сервере (дальше и бот, и запись — в ней), ждём свежий me — и открываем запись; у окна — сразу с услугой, врачом и временем.
 */
export function Find({ ctx }: { ctx: Ctx }) {
  const client = useQueryClient()
  return (
    <FindScreen t={ctx.t} lang={ctx.lang} me={ctx.me} actions={{
      open: async (clinicId, preset) => {
        await unwrap(api.PUT('/api/patient/clinic', { body: { clinicId } }))
        await client.invalidateQueries({ queryKey: ['me'] })
        void client.invalidateQueries({ queryKey: ['patient-smile'] })
        ctx.go({ name: 'book', preset })
      },
      opinion: () => ctx.go({ name: 'opinion' }),
      errorText: (e) => errorText(ctx.t, e, ctx.me.clinicContact),
    }} />
  )
}

/**
 * «Спросить клиники города»: экран — в OpinionScreen, здесь — «Записаться» по предложению: сервер выбирает клинику (с каналом «второе
 * мнение»), ждём свежий me и открываем запись — сразу к врачу из предложения, если он указан.
 */
export function Opinion({ ctx }: { ctx: Ctx }) {
  const client = useQueryClient()
  return (
    <OpinionScreen t={ctx.t} lang={ctx.lang} actions={{
      choose: async (offerId) => {
        const chosen = await unwrap(api.POST('/api/patient/opinions/offers/{offerId}/choose', { params: { path: { offerId } } }))
        await client.invalidateQueries({ queryKey: ['me'] })
        void client.invalidateQueries({ queryKey: ['patient-opinions'] })
        ctx.go({ name: 'book', doctorId: chosen.doctorId ?? undefined })
      },
      errorText: (e) => errorText(ctx.t, e, ctx.me.clinicContact),
    }} />
  )
}

/** Новости клиники: видны всем пациентам клиники; в бот — только если пациент сам включил. */
export function News({ ctx }: { ctx: Ctx }) {
  const { me, t, lang } = ctx
  const client = useQueryClient()
  const news = useQuery({ queryKey: ['patient-news'], queryFn: () => unwrap(api.GET('/api/patient/news')) })
  const toggle = useMutation<unknown, ApiError, boolean>({
    mutationFn: (subscribed) => unwrap(api.PUT('/api/patient/news/subscription', { body: { subscribed } })),
    onSuccess: () => {
      haptic('success')
      void client.invalidateQueries({ queryKey: ['patient-news'] })
    },
  })
  const d = news.data
  return (
    <PaPage title={t('news')} sub={d && (d.subscribed ? t('newsSubscribed') : t('newsOffer'))} className="pa-narrow">
      {news.isPending && <Loading text={t('loading')} offlineText={t('offlineWait')} />}
      {news.error && <p className="error" role="alert">{errorText(t, news.error, me.clinicContact)}</p>}
      {d && (
        <>
          <div className="pa-actions">
            <button type="button" className={d.subscribed ? 'btn' : 'btn primary'} disabled={toggle.isPending} onClick={() => toggle.mutate(!d.subscribed)}>
              <LineIcon name="bell" size={18} />{d.subscribed ? t('newsOff') : t('newsOn')}</button>
          </div>
          {toggle.error && <p className="error" role="alert">{errorText(t, toggle.error, me.clinicContact)}</p>}
          {d.news?.length ? (
            <ul className="pa-list">
              {d.news.map((n, i) => <li key={i}><article className="pa-card">{n.createdAt && <p className="pa-hint">{whenAt(lang, n.createdAt)}</p>}<p className="pa-news-text">{n.text}</p></article></li>)}
            </ul>
          ) : <EmptyState compact title={t('newsNone')} />}
        </>
      )}
    </PaPage>
  )
}
