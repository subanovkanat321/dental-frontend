import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ask } from '../lib/confirm'
import { useState, type ChangeEvent, type FormEvent, type ReactNode } from 'react'

import { api, ApiError, unwrap, upload, type Schemas } from '../api/client'
import { SaveBar } from '../layout/SaveBar'
import { resizePhoto } from '../medical/thumb'
import { useDirty } from '../lib/unsaved'
import { useClose } from '../lib/useClose'
import { ChairField, ChairHoursHint } from './ChairField'
import { HoursLink } from './HoursLink'
import { DoctorPatientPhone } from './DoctorPatientPhone'
import { DoctorPay } from './DoctorPay'
import { DoctorServices } from './DoctorServices'
import { DoctorSiteProfile } from './DoctorSiteProfile'
import { InviteLink } from './InviteLink'
import { DoctorPhone, StaffPhone, type Doctor } from './PhoneParts'
import { isPhoneLogin } from './texts'
import { ChangeTelegram } from './TelegramChange'
import { RolesEditor } from './RolesEditor'
import { choiceOf, ROLE_CHOICES } from './staffRoles'
import { Spinner } from '../layout/Loading'
import { HelpHint } from '../help/HelpHint'

type Me = Schemas['BookingViewsMe']

/** Врачи нужны почти везде (переключатель в «Расписании», «Касса», склад) — перечитать и me. */
function useRefreshDoctors() {
  const client = useQueryClient()
  return () => {
    void client.invalidateQueries({ queryKey: ['doctors-admin'] })
    void client.invalidateQueries({ queryKey: ['me'] })
  }
}

function firstError(e: ApiError | null): string | null {
  return e ? Object.values(e.fieldErrors)[0] ?? e.message : null
}

/** Подсказка у чужого вошедшего врача: профиль для пациентов он ведёт сам. */
export const SELF_PROFILE_HINT = 'Фото, имя и «о себе» врач заполняет сам — в «Моём профиле» (нажать на себя внизу меню).'

/**
 * Карточка врача (панель справа в «Персонале» или во всю ширину в «Моём профиле»). Руководителю сверху —
 * «Роли» (одно поле «Роль» со списком сочетаний, {@link RolesEditor}: пункт без «врача» — врач скрыт, история
 * остаётся). Дальше три раздела:
 * <ul>
 * <li>«Для пациентов» — фото, имя, «Кратко»: их видят пациенты в боте, ведёт сам врач. Админ у чужого
 * вошедшего врача видит их только для чтения; пока врач не вошёл («ждём входа») — заполняет черновик,
 * иначе бот покажет пациентам пустую карточку. Под ними «Телефон для пациентов» ({@link DoctorPatientPhone}, сам врач или
 * админ — и после входа врача): его номер в напоминаниях, если клиника выбрала «Номер врача приёма»; ниже — «Профиль на
 * сайте» ({@link DoctorSiteProfile}, V282: специализация, опыт, языки, образование — сам врач или руководитель);</li>
 * <li>«Работа» — услуги (админ или сам врач), часы работы строкой-ссылкой в «Рабочее время → График» (менять — там), кресло,
 * «Как оплатить мне» — реквизиты и QR врача ({@link DoctorPay}, админ или сам врач);</li>
 * <li>«Вход» — Telegram подключён или «ждём входа», приглашение, телефон.</li>
 * </ul>
 * Своя карточка (в том числе «Мой профиль») — без действий руководителя над собой: роль списком, только если
 * есть другой руководитель (иначе текстом), «Вход» — от первого лица, без ссылки-приглашения самому себе.
 * Telegram id руками не вписывают: привязка — ссылкой-приглашением или номером. Те же права проверяет сервер.
 */
export function DoctorPanel({ doctor: d, me, onClose, inline = false, afterProfile }: {
  doctor: Doctor
  me: Me
  onClose: () => void
  /** «Мой профиль»: разделы — карточками во всю рабочую область, а не панель справа */
  inline?: boolean
  /** «Мой профиль»: что поставить сразу под «Для пациентов» (телефон) */
  afterProfile?: ReactNode
}) {
  // Встроена в «Мой профиль»: «назад» и Esc — у страницы, иначе Esc уводит с несохранённым текстом
  const close = useClose(onClose, !inline)
  const refresh = useRefreshDoctors()
  const self = d.id === me.doctorId
  const admin = Boolean(me.admin)
  // Вошёл — Telegram или номер привязаны. У не-админа DoctorView без id — есть только признак
  const linked = d.telegramId != null || Boolean((d as Schemas['DoctorView']).telegramLinked)
  // Профиль для пациентов: сам врач; админ — только черновик до входа врача
  const editsProfile = self || (admin && !linked)
  // Услуги — сам врач или админ; регистратура — только часы работы
  const editsWork = self || admin
  const who = [self ? 'это вы' : null, d.role === 'ADMIN' ? 'и руководитель' : null, d.active === false ? 'скрыт' : null,
    admin && !linked ? 'ждём входа' : null].filter(Boolean).join(' · ') || 'Врач'
  // Свой профиль: «Работает» и «Удалить врача» — не здесь (снять с себя «Работает» — закрыть себе вход),
  // а у чужих врачей в «Персонале»
  const own = inline && self

  const profile = editsProfile
    ? <ProfileForm key={d.id} doctor={d} draft={!self} onSaved={refresh} who={inline ? <><strong>{d.fullName}</strong><span className="hint">{who}</span></> : undefined} />
    : <ProfileView doctor={d} />
  // «Телефон для пациентов» — сам врач и руководитель (и после входа врача), регистратуре сервер ответит 403
  // «Профиль на сайте» (V282) — сам врач и руководитель, и после входа врача: страница /c/<код>/d/<id>
  const siteProfile = editsWork && (
    <section className="doctor-site" aria-label="Профиль на сайте">
      <h4 className="group-title small">Профиль на сайте</h4>
      <DoctorSiteProfile key={`site-${d.id}`} doctorId={d.id} self={self}
        pageUrl={me.clinic?.code && d.active !== false ? `/c/${me.clinic.code}/d/${d.id}` : null} />
    </section>
  )
  const forPatients = editsWork
    ? <>{profile}<DoctorPatientPhone key={`phone-${d.id}`} doctorId={d.id} self={self} />{siteProfile}</>
    : profile
  const work = (
    <>
      {!own && <ActiveSwitch doctor={d} admin={admin} />}
      {editsWork && <DoctorServices key={d.id} doctorId={d.id} me={me} />}
      {/* Часы — только в «Рабочем времени → График» (один источник правды): здесь строка-ссылка туда.
          Карточку врача открывают руководитель, регистратура и он сам — все они видят его и в «Графике» */}
      <div className="hours-line">
        <HoursLink who={{ kind: 'doctor', id: d.id, name: d.fullName ?? '' }} />
        <ChairHoursHint doctorId={d.id} me={me} />
      </div>
      <ChairField key={`chair-${d.id}`} doctorId={d.id} me={me} />
      {/* Реквизиты для оплаты — сам врач и руководитель (регистратуре сервер ответит 403) */}
      {editsWork && <DoctorPay key={`pay-${d.id}`} doctorId={d.id} self={self} />}
    </>
  )
  // «Врач» = работает: роль без «врача» — врач скрыт (как прежний «Работает»), вернуть — снова виден пациентам
  // Себе роль списком — только если в клинике есть другой руководитель: последнего понизить нельзя
  const members = useQuery({ queryKey: ['members'], queryFn: () => unwrap(api.GET('/api/members')), enabled: admin && self })
  const otherAdmin = (members.data ?? []).some((m) => m.role === 'ADMIN' && !m.me)
  const roles = admin && (!self || otherAdmin)
    ? <RolesEditor key={`${d.active}-${d.role}`} me={me} doctorId={d.id} telegramId={d.telegramId} doctor={d.active !== false}
      role={(d.role as 'ADMIN' | 'RECEPTION' | undefined) ?? null} self={self} hasLogin={linked} name={d.fullName ?? ''} />
    : self && <OwnRole me={me} />
  const access = admin && !self ? <AccessAdmin doctor={d} inline={inline} onDone={refresh} /> : <OwnAccess doctor={d} inline={inline} />

  if (inline) {
    // «Мой профиль»: каждый раздел — подпись над карточкой, как «Телефон» и «Логин и пароль» на той же странице
    return (
      <aside className="doctor-inline" aria-label="Врач">
        <section className="settings-group" aria-label="Для пациентов">
          <h2>Для пациентов</h2>
          <div className="card-block">{forPatients}</div>
        </section>
        {afterProfile}
        {roles && (
          <section className="settings-group" aria-label="Роли">
            <h2>Роли</h2>
            <div className="card-block">{roles}</div>
          </section>
        )}
        <section className="settings-group" aria-label="Работа">
          <h2>Работа</h2>
          <div className="card-block doctor-work">{work}</div>
        </section>
        {(admin || self) && (
          <section className="settings-group" aria-label="Вход">
            <h2>Вход</h2>
            <div className="card-block">{access}</div>
          </section>
        )}
        {admin && !own && <RemoveDoctor doctor={d} onDone={() => { refresh(); onClose() }} />}
      </aside>
    )
  }

  return (
    <aside className="panel" aria-label="Врач">
      <header className="panel-head">
        <div>
          <h2>{d.fullName}</h2>
          <span className="hint">{who}</span>
        </div>
        <button type="button" className="btn ghost" aria-label="Закрыть" onClick={close}>✕</button>
      </header>

      {roles && (
        <section className="doctor-group" aria-label="Роли">
          <h3 className="group-title">Роли</h3>
          {roles}
        </section>
      )}

      <section className="doctor-group" aria-label="Для пациентов">
        <h3 className="group-title">Для пациентов</h3>
        {forPatients}
      </section>

      <section className="doctor-group" aria-label="Работа">
        <h3 className="group-title">Работа</h3>
        {work}
      </section>

      {(admin || self) && (
        <section className="doctor-group" aria-label="Вход">
          <h3 className="group-title">Вход</h3>
          {access}
        </section>
      )}

      {admin && !self && <RemoveDoctor doctor={d} onDone={() => { refresh(); onClose() }} />}
    </aside>
  )
}

/** «Для пациентов» — форма: фото, имя, «Кратко». draft — админ заполняет за врача, который ещё не вошёл. */
function ProfileForm({ doctor: d, draft, onSaved, who }: { doctor: Doctor; draft: boolean; onSaved: () => void; who?: ReactNode }) {
  const [form, setForm] = useState({ fullName: d.fullName ?? '', about: d.about ?? '' })
  const { dirty, commit } = useDirty(form)
  const [photoError, setPhotoError] = useState('')
  const save = useMutation<unknown, ApiError>({
    mutationFn: () => unwrap(api.PUT('/api/doctors/{id}/profile', { params: { path: { id: d.id } }, body: form })),
    onSuccess: () => {
      commit()
      onSaved()
    },
  })
  const photo = useMutation<unknown, ApiError | Error, File>({
    mutationFn: async (file) => {
      const body = new FormData()
      body.append('photo', await resizePhoto(file, 800, 0.85), 'photo.jpg')
      return upload(`/api/doctors/${d.id}/photo`, body)
    },
    onSuccess: onSaved,
    onError: (e) => setPhotoError(e instanceof ApiError ? e.fieldErrors.photo ?? e.message : 'Не получилось открыть фото — выберите другое'),
  })
  const removePhoto = useMutation<unknown, ApiError>({
    mutationFn: () => unwrap(api.DELETE('/api/doctors/{id}/photo', { params: { path: { id: d.id } } })),
    onSuccess: onSaved,
  })
  const pick = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    setPhotoError('')
    if (file) photo.mutate(file)
  }
  const set = (key: 'fullName' | 'about') => (e: { target: { value: string } }) => {
    save.reset()
    setForm({ ...form, [key]: e.target.value })
  }
  const submit = (e: FormEvent) => {
    e.preventDefault()
    save.mutate()
  }
  return (
    <>
      {draft && <p className="hint">Врач ещё не вошёл — можно заполнить черновик <HelpHint title="Черновик профиля">Чтобы пациенты не видели в боте пустую карточку. Войдёт — поправит сам.</HelpHint></p>}
      <div className="profile-photo">
        {d.photoUrl ? <img src={d.photoUrl} alt="Фото врача" /> : <span className="photo-empty" aria-hidden="true">{(d.fullName ?? '?').slice(0, 1)}</span>}
        <div className="profile-photo-side">
        {who && <p className="profile-who">{who}</p>}
        <div className="actions">
          <label className="btn">
            {photo.isPending ? <><Spinner />Загружаем…</> : d.photoUrl ? 'Сменить фото' : 'Загрузить фото'}
            <input type="file" accept="image/*" className="sr-only" aria-label="Фото врача" disabled={photo.isPending} onChange={pick} />
          </label>
          {d.photoUrl && <button type="button" className="btn ghost" disabled={removePhoto.isPending} onClick={() => removePhoto.mutate()}>Удалить фото</button>}
        </div>
        </div>
      </div>
      {(photoError || removePhoto.error) && <p className="error" role="alert">{photoError || removePhoto.error?.message}</p>}
      <form className="form" aria-label="Данные врача" onSubmit={submit}>
        <label className="field"><span>Имя</span>
          <input value={form.fullName} required maxLength={100} onChange={set('fullName')} />
        </label>
        <label className="field"><span>Кратко о себе — видят пациенты в боте</span>
          <textarea value={form.about} maxLength={300} rows={2} placeholder="Например: ортодонт, брекеты" onChange={set('about')} />
        </label>
        <SaveBar dirty={dirty} saving={save.isPending} saved={save.isSuccess} savedText="Профиль врача сохранён" error={firstError(save.error)} />
      </form>
    </>
  )
}

/** «Для пациентов» — только посмотреть: чужой вошедший врач ведёт свой профиль сам. */
function ProfileView({ doctor: d }: { doctor: Doctor }) {
  return (
    <div className="profile-view">
      <div className="profile-photo">
        {d.photoUrl ? <img src={d.photoUrl} alt="Фото врача" /> : <span className="photo-empty" aria-hidden="true">{(d.fullName ?? '?').slice(0, 1)}</span>}
        <dl className="profile-facts">
          <dt>Имя</dt><dd>{d.fullName}</dd>
          <dt>Кратко о себе</dt><dd>{d.about?.trim() || <span className="hint">не заполнено</span>}</dd>
        </dl>
      </div>
      <p className="hint">Ведёт сам врач <HelpHint title="Для пациентов">{SELF_PROFILE_HINT}</HelpHint></p>
    </div>
  )
}

/** Своя роль текстом: руководителю, если он единственный, и остальным (роль меняет руководитель). */
function OwnRole({ me }: { me: Me }) {
  const choice = choiceOf(true, me.admin ? 'ADMIN' : me.reception ? 'RECEPTION' : null)
  const [, label, hint] = ROLE_CHOICES.find(([c]) => c === choice) ?? ROLE_CHOICES[0]!
  return (
    <div className="own-role">
      <p><strong>{label}</strong><span className="hint"> — {hint}</span></p>
      <p className="hint small">{me.admin
        ? 'Вы единственный руководитель клиники: роль можно поменять, когда назначите ещё одного руководителя.'
        : 'Роль меняет руководитель клиники.'}</p>
    </div>
  )
}

/** «Вход» в своей карточке — от первого лица, без ссылки-приглашения самому себе. */
function OwnAccess({ doctor: d, inline }: { doctor: Doctor; inline: boolean }) {
  const byPhone = isPhoneLogin(d.telegramId)
  return (
    <>
      {d.telegramId != null && <p className="tone-ok">{byPhone ? '✓ Вы входите по номеру (без Telegram)' : '✓ Ваш Telegram подключён'}</p>}
      <p className="hint">{inline
        ? 'Номер — в разделе «Телефон», пароль (только для входа без Telegram) — в «Логин и пароль».'
        : 'Телефон и пароль — в «Моём профиле» (нажать на себя внизу меню).'}
        {byPhone ? '' : ' Завели новый Telegram для работы — «Мой профиль» → «Telegram» → «Сменить Telegram».'}</p>
    </>
  )
}

/** «Работает» — текстом для не-руководителя; руководитель меняет полем «Роль» в «Ролях». */
function ActiveSwitch({ doctor: d, admin }: { doctor: Doctor; admin: boolean }) {
  // Руководителю «Работает» — поле «Роль» в «Ролях» выше
  if (admin) return null
  return <p className="hint">{d.active !== false ? 'Работает — пациенты видят врача в боте.' : 'Скрыт — пациенты врача не видят.'}</p>
}

/** «Вход» для руководителя: Telegram подключён или «ждём входа», приглашение, телефон. Права — в «Ролях». */
function AccessAdmin({ doctor: d, inline, onDone }: { doctor: Doctor; inline: boolean; onDone: () => void }) {
  const [invite, setInvite] = useState<string | null>(null)
  const byPhone = isPhoneLogin(d.telegramId)
  const linked = d.telegramId != null
  const makeInvite = useMutation<Schemas['DoctorInvitesInvite'], ApiError>({
    mutationFn: () => unwrap(api.POST('/api/doctors/{id}/invite', { params: { path: { id: d.id } } })),
    onSuccess: (i) => setInvite(i.token ?? null),
  })
  return (
    <>
      <p className={linked ? 'tone-ok' : 'tone-wait'}>{byPhone ? '✓ Входит по номеру (без Telegram)' : linked ? '✓ Telegram подключён' : 'Ждём входа'}{' '}
        <HelpHint title="Вход врача">{byPhone
          ? 'Появился Telegram — пришлите ссылку: после «Начать» в боте врач будет входить через Telegram.'
          : linked
            ? 'Врач завёл новый Telegram для работы — «Сменить Telegram» ниже: вход переедет со всеми пациентами и данными.'
            : 'Уведомления о приёмах пока приходят вам. Пришлите врачу ссылку: он нажмёт «Начать» в боте и дальше сам заполнит фото, имя и «о себе».'}</HelpHint></p>
      {invite
        ? <InviteLink start={`join_${invite}`} name={d.fullName ?? ''} toWhom="врачу" />
        : <button type="button" className="btn" disabled={makeInvite.isPending} onClick={() => makeInvite.mutate()}>
          {linked ? 'Новая ссылка-приглашение' : 'Пригласить по ссылке'}</button>}
      {makeInvite.error && <p className="error">{makeInvite.error.message}</p>}
      {linked && !byPhone && <ChangeTelegram telegramId={d.telegramId!} name={d.fullName ?? ''} phone={d.phone} />}
      <DoctorPhone doctor={d} onDone={onDone} />
      {linked && !inline && <StaffPhone telegramId={d.telegramId!} phone={d.phone} phoneOnly={d.phoneOnly} name={d.fullName} />}

    </>
  )
}

function RemoveDoctor({ doctor: d, onDone }: { doctor: Doctor; onDone: () => void }) {
  const remove = useMutation<unknown, ApiError>({
    mutationFn: () => unwrap(api.DELETE('/api/doctors/{id}', { params: { path: { id: d.id } } })),
    onSuccess: onDone,
  })
  return (
    <div className="danger-zone">
      <div className="danger-line">
        <button type="button" className="btn danger" disabled={remove.isPending}
          onClick={() => void ask(`Удалить врача «${d.fullName}»?`).then((ok) => ok && remove.mutate())}>Удалить врача</button>
        <HelpHint title="Удалить врача">Удалить можно врача без приёмов — например, заведённого для пробы. Ушедшего врача скройте: роль «Врач скрыт» — история останется.</HelpHint>
      </div>
      {remove.error && <p className="error" role="alert">{remove.error.message}</p>}
    </div>
  )
}
