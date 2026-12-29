import { useMutation, useQuery } from '@tanstack/react-query'
import { useState } from 'react'

import { api, unwrap, type ApiError, type Schemas } from '../api/client'
import { ask } from '../lib/confirm'
import { telegram } from '../lib/telegram'
import { telegramHears } from '../lib/telegramBridge'
import type { Lang } from './i18n'
import { disablePush } from './patientPush'
import './deleteMyData.css'

const RU = {
  open: 'Удалить мои данные',
  title: 'Удалить мои данные?',
  visits: (n: number) => `Будущие записи отменятся: ${n}. Врач увидит, что время свободно.`,
  now: 'Сразу удалятся вход, номер телефона в боте, напоминания, уведомления и обращения.',
  card: 'Карточки, где вы ещё не лечились, сотрутся сразу. Если лечились — клиника получит просьбу удалить карточку: медицинские записи она обязана хранить, поэтому решает руководитель.',
  family: 'Карточки детей и родных останутся в клинике, но из вашего Telegram их больше не будет видно.',
  bonuses: 'Доступ к плану лечения, снимкам, гарантиям и бонусам пропадёт. Нужные снимки скачайте заранее.',
  agree: 'Понимаю, вернуть это нельзя',
  submit: 'Удалить мои данные',
  pending: 'Удаляем…',
  cancel: 'Отмена',
  sure: 'Удалить ваши данные из Tish навсегда?',
  yes: 'Удалить навсегда',
  doneTitle: 'Готово, вы удалены из Tish',
  doneErased: 'Ваши данные стёрты.',
  doneAsked: 'Вход и напоминания удалены, клиника получила просьбу удалить карточку.',
  copies: 'В зашифрованных резервных копиях данные хранятся до 60 дней и стираются вместе с ними.',
  close: 'Закрыть',
}

const KY: typeof RU = {
  open: 'Маалыматтарымды өчүрүү',
  title: 'Маалыматтарымды өчүрөсүзбү?',
  visits: (n) => `Алдыдагы жазылуулар жокко чыгат: ${n}. Дарыгер убакыт бошогонун көрөт.`,
  now: 'Кирүү, боттогу телефон номери, эскертмелер, билдирмелер жана кайрылуулар дароо өчөт.',
  card: 'Дарылана элек клиникадагы карточка дароо өчүрүлөт. Дарылансаңыз — клиникага карточканы өчүрүү өтүнүчү барат: медициналык жазууларды ал сактоого милдеттүү, ошондуктан жетекчиси чечет.',
  family: 'Балдардын жана туугандардын карточкалары клиникада калат, бирок сиздин Telegramдан көрүнбөйт.',
  bonuses: 'Дарылоо планы, сүрөттөр, кепилдиктер жана бонустар жеткиликсиз болот. Керектүү сүрөттөрдү алдын ала жүктөп алыңыз.',
  agree: 'Түшүндүм, кайра кайтаруу мүмкүн эмес',
  submit: 'Маалыматтарымды өчүрүү',
  pending: 'Өчүрүлүүдө…',
  cancel: 'Жок, калсын',
  sure: 'Маалыматтарыңызды Tishтен биротоло өчүрөбүзбү?',
  yes: 'Биротоло өчүрүү',
  doneTitle: 'Даяр, сиз Tishтен өчүрүлдүңүз',
  doneErased: 'Маалыматтарыңыз өчүрүлдү.',
  doneAsked: 'Кирүү жана эскертмелер өчүрүлдү, клиникага карточканы өчүрүү өтүнүчү жетти.',
  copies: 'Шифрленген камдык көчүрмөлөрдө маалымат 60 күнгө чейин сакталып, анан өчөт.',
  close: 'Жабуу',
}

/**
 * «Удалить мои данные» — внизу «Профиля» Mini App и кабинета (App Store 5.1.1(v), Google Play). Два подтверждения: галочка
 * «вернуть нельзя» и вопрос. Карточку с лечением стирает не пациент, а руководитель клиники — она обязана хранить
 * медицинские записи; бэкенд — PatientSelfErasure.
 */
export function DeleteMyData({ lang, className }: { lang: Lang; className: string }) {
  const t = lang === 'ky' ? KY : RU
  const [open, setOpen] = useState(false)
  const [agreed, setAgreed] = useState(false)
  const preview = useQuery({ queryKey: ['patient-erasure'], queryFn: () => unwrap(api.GET('/api/patient/erasure')), enabled: open })
  const leave = useMutation<Schemas['PatientSelfErasureResult'], ApiError>({
    mutationFn: async () => {
      // Подписку устройства гасим до удаления: после него сессии уже нет
      await disablePush().catch(() => null)
      return unwrap(api.POST('/api/patient/erasure', { body: { confirm: 'УДАЛИТЬ' } }))
    },
  })
  const submit = () => void ask(t.sure, { ok: t.yes, cancel: t.cancel, danger: true }).then((ok) => { if (ok) leave.mutate() })
  const close = () => {
    const app = telegramHears() ? telegram() : null
    if (app) app.close?.()
    else window.location.assign('/')
  }
  if (leave.data) {
    return (
      <div className="delete-my-data" role="dialog" aria-modal="true" aria-label={t.doneTitle}>
        <div className="delete-my-data-done">
          <h2>{t.doneTitle}</h2>
          <p>{leave.data.asked ? t.doneAsked : t.doneErased}</p>
          <p className="hint">{t.copies}</p>
          <button type="button" className="btn primary" autoFocus onClick={close}>{t.close}</button>
        </div>
      </div>
    )
  }
  if (!open) return <button type="button" className={className} onClick={() => setOpen(true)}>{t.open}</button>
  const visits = preview.data?.visits ?? 0
  return (
    <form className="delete-my-data-form" aria-label={t.title} onSubmit={(e) => { e.preventDefault(); submit() }}>
      <h3>{t.title}</h3>
      <ul>
        {visits > 0 && <li><strong>{t.visits(visits)}</strong></li>}
        <li>{t.now}</li>
        <li>{t.card}</li>
        <li>{t.bonuses}</li>
        <li>{t.family}</li>
      </ul>
      <label className="delete-my-data-agree">
        <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} /> <span>{t.agree}</span>
      </label>
      {(leave.error ?? preview.error) && <p className="error" role="alert">{(leave.error ?? preview.error)!.message}</p>}
      <div className="actions">
        <button type="submit" className="btn danger-fill" disabled={!agreed || !preview.isSuccess || leave.isPending}>{leave.isPending ? t.pending : t.submit}</button>
        <button type="button" className="btn" disabled={leave.isPending} onClick={() => { setOpen(false); setAgreed(false); leave.reset() }}>{t.cancel}</button>
      </div>
    </form>
  )
}
