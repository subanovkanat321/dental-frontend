import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import { LineIcon } from '../../layout/LineIcon'
import { api, unwrap, type ApiError } from '../../api/client'
import { MainButton } from '../../lib/MainButton'
import { hasDigits } from '../../lib/personName'
import { haptic } from '../../lib/telegram'
import { CommentField } from '../TimeAsk'
import { BookingPlate, type Chosen, type ContactsArgs } from '../Wizard'
import { defaultWho, errorText, formErrors, NO_RELATIVE, promoFromUrl, relativeBody, type Booking, type Ctx, type Me, type Who } from './model'
import { PromoField } from './PromoField'
import { useSharePhone } from './useSharePhone'
import { Consent, OwnPhone, RelativeFields, WhoField } from './Who'

/** Шаг «Контакты» записи: кого записываем, имя (из Telegram — уже известно), телефон из Telegram, комментарий, промокод, согласие. */
export function BookContacts({ ctx, chosen, active, onTaken, forName }: { ctx: Ctx; forName?: string } & ContactsArgs) {
  const { me, t, lang } = ctx
  const client = useQueryClient()
  const [who, setWho] = useState<Who>(() => (me.relatives ?? []).find((r) => r.fullName === forName)?.id ?? defaultWho(me))
  const [relative, setRelative] = useState(NO_RELATIVE)
  const relativeName = who === 'new' ? relative.fullName.trim() : (me.relatives ?? []).find((r) => r.id === who)?.fullName ?? ''
  // Своё имя нужно для себя и для первой записи ребёнка, когда своей карточки ещё нет
  const askOwnName = who === 'self' || (who === 'new' && !me.hasCard)
  const [name, setName] = useState(me.fullName ?? '')
  // Имя уже известно (Telegram, прошлая запись) — строкой с «Изменить», а не полем
  const [nameOpen, setNameOpen] = useState(!me.fullName)
  const [comment, setComment] = useState('')
  const [consent, setConsent] = useState(false)
  // «Откуда вы о нас узнали?» — только новому пациенту (сервер прислал варианты), необязательно
  const [sourceId, setSourceId] = useState<number | null>(null)
  const [sourceOpen, setSourceOpen] = useState(false)
  // Промокод из рекламы: из ссылки (бот запомнил — me.promoCode; Mini App по ссылке с ?promo=) или вписал сам
  const [promo, setPromo] = useState(() => me.promoCode ?? promoFromUrl())
  const [promoOpen, setPromoOpen] = useState(() => promo !== '')
  const [phone, setPhone] = useState(me.phone ?? '')
  const [errors, setErrors] = useState<Record<string, string>>({})

  const book = useMutation<Booking, ApiError, Chosen>({
    mutationFn: (c) => unwrap(api.POST('/api/patient/booking', {
      body: { ...(c.doctorId == null ? {} : { doctorId: c.doctorId }), serviceTypeId: c.service.id, startAt: c.startAt, fullName: name, consent: true,
        comment: comment.trim(), sourceId: sourceId ?? undefined,
        promoCode: promo.trim() || undefined,
        patientId: typeof who === 'number' ? who : undefined,
        relative: who === 'new' ? relativeBody(relative) : undefined },
    })),
    onSuccess: (booking) => {
      haptic('success')
      // Сразу в «Приёмах» (ближайшая остаётся в booking); новый родственник и порядок — со свежим me
      client.setQueryData<Me>(['me'], (old) => (old ? { ...old, booking: old.booking ?? booking, bookings: [...(old.bookings ?? []), booking], phone } : old))
      void client.invalidateQueries({ queryKey: ['me'] })
      void client.invalidateQueries({ queryKey: ['patient-smile'] })
      ctx.instead({ name: 'ticket', id: booking.id }, t('bookedNotice'))
    },
    onError: (e) => {
      haptic('error')
      if (e.code === 'time-taken') {
        // Время успели занять (в том числе гонка в базе — 409): к шагу «Время» со свежей сеткой
        setErrors({})
        onTaken()
      } else if (e.code === 'already-booked') {
        ctx.reload(undefined, { name: 'visits' })
      } else {
        const next = formErrors(t, lang, e.fieldErrors)
        if (next.promo) setPromoOpen(true)
        if (next.name) setNameOpen(true)
        setErrors(Object.values(next).some(Boolean) ? next : { form: errorText(t, e, me.clinicContact) })
      }
    },
  })

  const submit = () => {
    if (!chosen) return
    haptic('warning')
    if (who === 'new' && !relativeName) setErrors({ relName: t('relativeNameRequired') })
    else if (who === 'new' && hasDigits(relativeName)) setErrors({ relName: t('nameDigits') })
    // Дата рождения набрана не вся: что не так, уже написано под полем
    else if (who === 'new' && relative.birthUnfinished) return
    else if (askOwnName && (!name.trim() || hasDigits(name))) {
      setNameOpen(true)
      setErrors({ name: t(name.trim() ? 'nameDigits' : 'nameRequired') })
    } else if (!phone) setErrors({ phone: t('phoneRequired') })
    else if (!consent) setErrors({ consent: t('consentRequired') })
    else {
      setErrors({})
      book.mutate(chosen)
    }
  }

  const { sharing, sharePhone } = useSharePhone(t, (fresh) => {
    setPhone(fresh.phone ?? '')
    if (!name && fresh.fullName) setName(fresh.fullName)
  }, (message) => setErrors(message ? { phone: message } : {}))
  const err = (key: string) => errors[key] && <p className="error" role="alert">{errors[key]}</p>
  const sources = me.sourceChoices ?? []

  return (
    <div className="contacts-step">
      <WhoField ctx={ctx} who={who} onChange={(w) => { setWho(w); setErrors({}) }} />
      {who === 'new' && <RelativeFields ctx={ctx} value={relative} errors={errors} onChange={(r) => { setRelative(r); setErrors({}) }} />}
      {askOwnName && (nameOpen ? (
        <label className="field"><span>{who === 'self' ? t('patientName') : t('yourName')}</span>
          <input value={name} maxLength={200} autoComplete="name" enterKeyHint="done"
            onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }} onChange={(e) => { setName(e.target.value); setErrors({}) }} /></label>
      ) : (
        <div className="field"><span>{who === 'self' ? t('patientName') : t('yourName')}</span>
          <div className="picked picked-row"><span>{name}</span>
            <button type="button" className="link" aria-label={t('nameEdit')} onClick={() => setNameOpen(true)}>{t('wizChange')}</button></div>
        </div>
      ))}
      {err('name')}
      <OwnPhone ctx={ctx} self={who === 'self'} phone={phone} sharing={sharing} onShare={sharePhone} />
      {err('phone')}
      {/* Необязательное — свёрнуто: запись короче, кто хочет — раскроет */}
      <CommentField t={t} value={comment} onChange={setComment} error={errors.comment} />
      <PromoField ctx={ctx} value={promo} open={promoOpen} error={errors.promo} onOpen={() => setPromoOpen(true)} onChange={(v) => { setPromo(v); setErrors({}) }} />
      {sources.length > 0 && !sourceOpen && <button type="button" className="link promo-open" onClick={() => setSourceOpen(true)}><LineIcon name="plus" size={18} />{t('sourceQuestion')}</button>}
      {sources.length > 0 && sourceOpen && (
        <div className="field">
          <span>{t('sourceQuestion')}</span>
          <div className="source-chips" role="group" aria-label={t('sourceQuestion')}>
            {sources.map((c) => (
              <button key={c.id} type="button" className="source-chip" aria-pressed={sourceId === c.id} onClick={() => setSourceId(sourceId === c.id ? null : c.id)}>
                <span aria-hidden="true">{c.emoji}</span> {(lang === 'ky' && c.titleKy) || c.title}
              </button>
            ))}
          </div>
          <span className="hint">{t('sourceOptional')}</span>
        </div>
      )}
      {/* Итог — над согласием: кнопка «Записаться» прилипает к низу экрана и плашку под собой не закрывает */}
      {chosen && <BookingPlate t={t} lang={lang} chosen={chosen} via="telegram" />}
      <Consent ctx={ctx} self={who === 'self'} name={relativeName} checked={consent} onChange={(v) => { setConsent(v); setErrors({}) }} onPrivacy={() => ctx.go({ name: 'privacy' })} />
      {err('consent')}
      {err('form')}
      {active && <MainButton busy={book.isPending} onClick={submit} text={t('book')} />}
    </div>
  )
}
