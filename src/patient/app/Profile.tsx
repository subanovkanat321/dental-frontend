import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import { api, unwrap, type ApiError } from '../../api/client'
import { usePatientPlatformInfo } from '../../api/platform'
import { BirthInput } from '../../layout/BirthInput'
import { LineIcon } from '../../layout/LineIcon'
import { ask } from '../../lib/confirm'
import { hasDigits } from '../../lib/personName'
import { haptic, inTelegram } from '../../lib/telegram'
import { formatPhone } from '../../lib/time'
import { cabinetText } from '../cabinet/texts'
import { DeleteMyData } from '../DeleteMyData'
import { LabDoorCard } from '../LabDoorCard'
import { MoveTelegram } from '../MoveTelegram'
import type { T } from '../i18n'
import { PatientPushCard } from '../PatientPushCard'
import { disablePush } from '../patientPush'
import { leave } from './leave'
import { errorText, type Ctx } from './model'
import { LangSwitch, ThemeSwitch } from './Switches'
import { PaAction, PaAvatar, PaCard, PaPage } from './ui'

/**
 * «Профиль»: своё в одном месте — имя, дата рождения и телефон, язык и оформление, уведомления, выход (в Telegram — только «на
 * всех устройствах»: закрыть кабинет, забытый в чужом браузере). Телефон здесь не меняется: его подтверждает Telegram. Семья — отдельным разделом.
 */
export function ProfileScreen({ ctx }: { ctx: Ctx }) {
  const { me, t, lang } = ctx
  const ct = cabinetText(lang)
  // Вошёл на сайте или в приложении Tish; в Telegram входа нет — там закрываем только забытые кабинеты в браузерах
  const web = !!me.patientLogin
  const everywhere = useMutation<unknown, ApiError>({
    mutationFn: async () => {
      await unwrap(api.POST('/api/patient/logout-all'))
      if (web) await disablePush().catch(() => null)
    },
    onSuccess: () => (web ? window.location.assign('/my') : haptic('success')),
    onError: () => haptic('error'),
  })
  const leaveAll = () => void ask(web ? t('logoutAllAsk') : ct('logoutAllConfirm'), { ok: t('logoutAll'), cancel: t('stay'), danger: true })
    .then((ok) => { if (ok) everywhere.mutate() })
  return (
    <PaPage title={t('profileTitle')} sub={t('paProfileSub')} className="profile">
      <div className="pa-cols">
        <div className="pa-col">
          <PaCard title={t('paMyData')} icon="user" tone="profile">
            <div className="pa-me"><PaAvatar name={me.fullName} size="lg" /><div><strong>{me.fullName || t('familyMe')}</strong>
              {me.phone ? <span className="pa-hint"><span className="num nowrap">{formatPhone(me.phone)}</span> · {t('phoneFromTelegram')}</span> : <span className="pa-hint">{t('paNoPhone')}</span>}</div></div>
            <ProfileEdit ctx={ctx} />
            <p className="pa-hint">{t('profileChange')}</p>
          </PaCard>
        </div>
        <div className="pa-col">
          <PaCard title={t('paLook')} icon="sun" tone="care">
            <div className="pa-setting"><span>{t('profileLang')}</span><LangSwitch lang={lang} onChange={ctx.onLang} /></div>
            <div className="pa-setting"><span>{t('profileTheme')}</span><ThemeSwitch t={t} /></div>
          </PaCard>
          <LabDoorCard t={t} />
          <PatientPushCard t={t} patientLogin={me.patientLogin} />
          <PaCard title={t('paAccount')} icon="out" tone="clinics" className="profile-exit">
            <div className="pa-actions">
              {web && <button type="button" className="btn" onClick={() => leave(t)}>{t('logout')}</button>}
              <button type="button" className="btn danger" disabled={everywhere.isPending} onClick={leaveAll}>{t('logoutAll')}</button>
            </div>
            <p className="pa-hint" role="status">{everywhere.isSuccess && !web ? ct('logoutAllDone') : t('logoutAllHint')}</p>
            <MoveTelegram lang={lang} />
            {everywhere.error && <p className="error" role="alert">{errorText(t, everywhere.error, me.clinicContact)}</p>}
          </PaCard>
          <AboutTish t={t} />
          <div className="pa-small-links">
            <button type="button" className="link privacy-link" onClick={() => ctx.go({ name: 'privacy' })}><LineIcon name="shield" size={16} />{t('privacy')}</button>
            <DeleteMyData lang={lang} className="link delete-my-data-link" />
          </div>
        </div>
      </div>
    </PaPage>
  )
}

/** «О Tish»: сайт и техподдержка платформы — данные задаёт владелец платформы («Платформа → Настройки»); пустых строк нет. */
function AboutTish({ t }: { t: T }) {
  const info = usePatientPlatformInfo().data
  const phones = (info?.supportPhones?.length ? info.supportPhones : info?.supportPhone ? [info.supportPhone] : []).filter(Boolean)
  const tg = info?.supportUrl || (info?.supportTelegram ? `https://t.me/${info.supportTelegram.replace(/^@/, '')}` : '')
  const wa = (info?.supportWhatsapp ?? '').replace(/\D/g, '')
  return (
    <PaCard title={t('aboutTish')} icon="info" tone="profile" hint={t('aboutTishHint')} className="about-tish">
        <div className="pa-actions">
          <PaAction icon="globe" href="https://tish.kg">{t('aboutSite')}</PaAction>
          {tg && <PaAction icon="send" href={tg}>{t('aboutSupportTg')}</PaAction>}
          {wa && <PaAction icon="whatsapp" href={`https://wa.me/${wa}`}>{t('aboutSupportWa')}</PaAction>}
        </div>
        {phones.length > 0 && <p className="hint">{t('aboutPhone')}: {phones.map((p) => ({ show: p, tel: `tel:+${p.replace(/\D/g, '')}` })).map((p) => <a key={p.tel} className="num" href={p.tel} onClick={inTelegram(p.tel)}>{p.show} </a>)}</p>}
        {info?.supportEmail && <p className="hint">{t('aboutEmail')}: <a href={`mailto:${info.supportEmail}`}>{info.supportEmail}</a></p>}
    </PaCard>
  )
}

/**
 * Имя и дата рождения правит сам пациент: сервер обновляет карточку в клиниках, где этот Telegram — своя карточка, —
 * врач видит то же самое. Карточки ещё нет (первая запись впереди) — поля скрыты: править нечего.
 */
function ProfileEdit({ ctx }: { ctx: Ctx }) {
  const { me, t } = ctx
  const client = useQueryClient()
  const [name, setName] = useState(me.fullName ?? '')
  const [birth, setBirth] = useState(me.birthDate ?? '')
  const [saved, setSaved] = useState(false)
  const save = useMutation<unknown, ApiError>({
    mutationFn: () => unwrap(api.PUT('/api/patient/profile', { body: { fullName: name.trim() || undefined, birthDate: birth || undefined } })),
    onSuccess: async () => {
      setSaved(true)
      haptic('success')
      await client.invalidateQueries({ queryKey: ['me'] })
    },
    onError: () => haptic('error'),
  })
  if (!me.hasCard) {
    return <p className="pa-fact"><span>{t('profileName')}</span><strong>{me.fullName || '—'}</strong></p>
  }
  const changed = name.trim() !== (me.fullName ?? '') || birth !== (me.birthDate ?? '')
  // Имя, записанное раньше (или пришедшее из Telegram), править не заставляем
  const digits = hasDigits(name) && name.trim() !== (me.fullName ?? '')
  return (
    <form className="profile-edit" onSubmit={(e) => { e.preventDefault(); setSaved(false); save.mutate() }}>
      <label>{t('profileName')}
        <input value={name} maxLength={200} autoComplete="name" onChange={(e) => { setName(e.target.value); setSaved(false) }} /></label>
      {digits && <p className="error" role="alert">{t('nameDigits')}</p>}
      <label>{t('profileBirth')}
        <BirthInput label={t('profileBirth')} locale={ctx.lang} value={birth} onChange={(e) => { setBirth(e.target.value); setSaved(false) }} /></label>
      <button type="submit" className="btn primary" disabled={!changed || digits || save.isPending || name.trim().length < 2}>{t('profileSave')}</button>
      {saved && !changed && <p className="hint" role="status">{t('profileSaved')}</p>}
      {save.error && <p className="error" role="alert">{errorText(t, save.error, me.clinicContact)}</p>}
    </form>
  )
}
