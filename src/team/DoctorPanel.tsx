import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ask } from '../lib/confirm'
import { useState, type ReactNode } from 'react'

import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { useClose } from '../lib/useClose'
import { ChairField, ChairHoursHint } from './ChairField'
import { HoursLink } from './HoursLink'
import { DoctorPay } from './DoctorPay'
import { DoctorBookingLink } from './DoctorBookingLink'
import { DoctorPatientsEditor, DoctorSiteEditor, OwnDoctorHeader } from './DoctorProfileEditor'
import { doctorRights, refreshDoctors } from './doctorRights'
import { DoctorServices } from './DoctorServices'
import { InviteLink } from './InviteLink'
import { MyWhatsApp } from './MyWhatsApp'
import { DoctorPhone, StaffPhone, type Doctor } from './PhoneParts'
import { isPhoneLogin, isSeatLogin } from './texts'
import { ChangeTelegram } from './TelegramChange'
import { RolesEditor } from './RolesEditor'
import { choiceOf, ROLE_CHOICES } from './staffRoles'
import { HelpHint } from '../help/HelpHint'

type Me = Schemas['BookingViewsMe']

/**
 * Карточка врача (панель справа в «Персонале» или во всю ширину в «Моём профиле»). «Для пациентов» и «Профиль на
 * сайте» — один общий редактор на оба места ({@link DoctorPatientsEditor}, {@link DoctorSiteEditor}): те же поля,
 * адреса и ключи кэша. В «Моём профиле» сверху — шапка «Вы — врач · специализация · клиника» ({@link OwnDoctorHeader}),
 * «Профиль на сайте» — отдельным разделом. Руководителю сверху —
 * «Роли» (одно поле «Роль» со списком сочетаний, {@link RolesEditor}: пункт без «врача» — врач скрыт, история
 * остаётся). Дальше три раздела:
 * <ul>
 * <li>«Для пациентов» — фото, имя, «Кратко»: их видят пациенты в боте, ведёт сам врач. Админ у чужого
 * вошедшего врача видит их только для чтения; пока врач не вошёл («ждём входа») — заполняет черновик,
 * иначе бот покажет пациентам пустую карточку. Под ними «Телефон для пациентов» (сам врач или
 * админ — и после входа врача): его номер в напоминаниях, если клиника выбрала «Номер врача приёма»; ниже — «Профиль на
 * сайте» (V282: специализация, опыт, языки, образование — сам врач или руководитель);</li>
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
  const client = useQueryClient()
  const refresh = () => refreshDoctors(client)
  // Права — одни на карточку в «Персонале» и «Мой профиль» (DoctorProfileEditor), те же проверяет сервер
  const { self, admin, linked, editsWork } = doctorRights(d, me)
  const who = [self ? 'это вы' : null, d.role === 'ADMIN' ? 'и руководитель' : null, d.active === false ? 'скрыт' : null,
    admin && !linked ? 'ждём входа' : null].filter(Boolean).join(' · ') || 'Врач'
  // Свой профиль: «Работает» и «Удалить врача» — не здесь (снять с себя «Работает» — закрыть себе вход),
  // а у чужих врачей в «Персонале»
  const own = inline && self

  // «Для пациентов» и «Профиль на сайте» — один редактор на оба места (DoctorProfileEditor)
  const patients = <DoctorPatientsEditor doctor={d} me={me} who={inline ? <><strong>{d.fullName}</strong><span className="hint">{who}</span></> : undefined} />
  const site = <DoctorSiteEditor doctor={d} me={me} />
  // Личная ссылка для записи (страница врача ?from=doctor): сам врач и руководитель — те же, кто ведёт «Профиль на сайте»
  const link = editsWork ? <DoctorBookingLink doctor={d} me={me} self={self} /> : null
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
  const access = admin && !self ? <AccessAdmin doctor={d} inline={inline} onDone={refresh} /> : <OwnAccess doctor={d} linked={linked} inline={inline} />

  if (inline) {
    // «Мой профиль»: каждый раздел — подпись над карточкой, как «Телефон» и «Логин и пароль» на той же странице
    return (
      <aside className="doctor-inline" aria-label="Врач">
        {self && <OwnDoctorHeader doctor={d} me={me} />}
        {link && (
          <section className="settings-group" aria-label="Моя ссылка для записи">
            <h2>{self ? 'Моя ссылка для записи' : 'Ссылка для записи к врачу'}</h2>
            <div className="card-block">{link}</div>
          </section>
        )}
        <section className="settings-group" aria-label="Для пациентов">
          <h2>Для пациентов</h2>
          <div className="card-block">{patients}</div>
        </section>
        {editsWork && (
          <section className="settings-group" aria-label="Профиль на сайте">
            <h2>Профиль на сайте</h2>
            <div className="card-block">{site}</div>
          </section>
        )}
        {afterProfile}
        {own && <MyWhatsApp />}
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

      {link && (
        <section className="doctor-group" aria-label="Ссылка для записи к врачу">
          <h3 className="group-title">{self ? 'Моя ссылка для записи' : 'Ссылка для записи к врачу'}</h3>
          {link}
        </section>
      )}

      <section className="doctor-group" aria-label="Для пациентов">
        <h3 className="group-title">Для пациентов</h3>
        {patients}
        {editsWork && (
          <section className="doctor-site" aria-label="Профиль на сайте">
            <h4 className="group-title small">Профиль на сайте</h4>
            {site}
          </section>
        )}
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
function OwnAccess({ doctor: d, linked, inline }: { doctor: Doctor; linked: boolean; inline: boolean }) {
  const byPhone = isPhoneLogin(d.telegramId)
  return (
    <>
      {/* У не-руководителя DoctorView без telegramId — есть только признак «вошёл» */}
      {linked && <p className="tone-ok">{d.telegramId == null ? '✓ Вход подключён' : isSeatLogin(d.telegramId) ? '✓ Вы входите своим входом Tish — клиники: «Я» → «Мои клиники»' : byPhone ? '✓ Вы входите по номеру (без Telegram)' : '✓ Ваш Telegram подключён'}</p>}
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
  const seat = isSeatLogin(d.telegramId)
  const linked = d.telegramId != null
  const makeInvite = useMutation<Schemas['DoctorInvitesInvite'], ApiError>({
    mutationFn: () => unwrap(api.POST('/api/doctors/{id}/invite', { params: { path: { id: d.id } } })),
    onSuccess: (i) => setInvite(i.token ?? null),
  })
  return (
    <>
      <p className={linked ? 'tone-ok' : 'tone-wait'}>{seat ? '✓ Входит своим входом Tish (работает и в другой клинике)'
        : byPhone ? '✓ Входит по номеру (без Telegram)' : linked ? '✓ Telegram подключён' : 'Ждём входа'}{' '}
        <HelpHint title="Вход врача">{seat
          ? 'Врач работает в нескольких клиниках Tish одним входом. Номер, пароль и Telegram он меняет сам. В вашей клинике он видит только ваших пациентов, как любой ваш врач. Убрать его — роль «Врач скрыт».'
          : byPhone
          ? 'Появился Telegram — пришлите ссылку: после «Начать» в боте врач будет входить через Telegram.'
          : linked
            ? 'Врач завёл новый Telegram для работы — «Сменить Telegram» ниже: вход переедет со всеми пациентами и данными.'
            : 'Уведомления о приёмах пока приходят вам. Пришлите врачу ссылку: он нажмёт «Начать» в боте и дальше сам заполнит фото, имя и «о себе».'}</HelpHint></p>
      {invite
        ? <InviteLink start={`join_${invite}`} name={d.fullName ?? ''} toWhom="врачу" />
        : <button type="button" className="btn" disabled={makeInvite.isPending} onClick={() => makeInvite.mutate()}>
          {linked ? 'Новая ссылка-приглашение' : 'Пригласить по ссылке'}</button>}
      {makeInvite.error && <p className="error">{makeInvite.error.message}</p>}
      {linked && !byPhone && !seat && <ChangeTelegram telegramId={d.telegramId!} name={d.fullName ?? ''} phone={d.phone} />}
      {!seat && <DoctorPhone doctor={d} onDone={onDone} />}
      {linked && !inline && !seat && <StaffPhone telegramId={d.telegramId!} phone={d.phone} phoneOnly={d.phoneOnly} name={d.fullName} />}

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
