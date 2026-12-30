import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import { api, unwrap, type ApiError, type Schemas } from '../../api/client'
import { MainButton } from '../../lib/MainButton'
import { hasDigits } from '../../lib/personName'
import { haptic } from '../../lib/telegram'
import { TimeWishFields } from '../TimeAsk'
import type { TimeWish } from '../timeWish'
import type { AskArgs } from '../Wizard'
import { daysOf, defaultWho, errorText, formErrors, NO_RELATIVE, relativeBody, type Ctx, type Me, type Who } from './model'
import { useSharePhone } from './useSharePhone'
import { Consent, OwnPhone, RelativeFields, WhoField } from './Who'

/**
 * «Подберите мне время» (V289 бэкенда): день, часть дня, комментарий врачу; для кого — тот же выбор, что у записи; имя и телефон
 * из Telegram, согласие. Это не запись — заявка в лист ожидания клиники: она подберёт окно и пришлёт его кнопкой «Записаться».
 */
export function AskTime({ ctx, service, doctorId, date, onDone }: { ctx: Ctx } & AskArgs) {
  const { me, t, lang } = ctx
  const client = useQueryClient()
  const [wish, setWish] = useState<TimeWish>({ date, part: 'ANY', comment: '' })
  const [who, setWho] = useState<Who>(() => defaultWho(me))
  const [relative, setRelative] = useState(NO_RELATIVE)
  const relativeName = who === 'new' ? relative.fullName.trim() : (me.relatives ?? []).find((r) => r.id === who)?.fullName ?? ''
  // Своё имя — для себя и для нового родственника, пока своей карточки нет (как у записи)
  const askOwnName = who === 'self' || (who === 'new' && !me.hasCard)
  const [name, setName] = useState(me.fullName ?? '')
  const [phone, setPhone] = useState(me.phone ?? '')
  const [consent, setConsent] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const { sharing, sharePhone } = useSharePhone(t, (fresh) => {
    setPhone(fresh.phone ?? '')
    if (!name && fresh.fullName) setName(fresh.fullName)
  }, (message) => setErrors(message ? { phone: message } : {}))
  const send = useMutation<Schemas['BookingViewsTimeRequest'], ApiError>({
    mutationFn: () => unwrap(api.POST('/api/patient/time-request', {
      body: { serviceTypeId: service.id, ...(doctorId == null ? {} : { doctorId }), ...(wish.date ? { date: wish.date } : {}), part: wish.part,
        fullName: name, consent: true, comment: wish.comment.trim() || undefined,
        patientId: typeof who === 'number' ? who : undefined,
        relative: who === 'new' ? relativeBody(relative) : undefined },
    })),
    onSuccess: (request) => {
      haptic('success')
      client.setQueryData<Me>(['me'], (old) => (old ? {
        ...old, timeRequests: [...(old.timeRequests ?? []).filter((r) => r.patientId !== request.patientId), request],
      } : old))
      onDone()
      ctx.reload(`${t('askSentTitle')}. ${t('askSentTg')}`, { name: 'home' })
    },
    onError: (e) => {
      haptic('error')
      const next = formErrors(t, lang, e.fieldErrors)
      setErrors(Object.values(next).some(Boolean) ? next : { form: errorText(t, e, me.clinicContact) })
    },
  })
  const submit = () => {
    haptic('warning')
    if (who === 'new' && !relativeName) setErrors({ relName: t('relativeNameRequired') })
    else if (who === 'new' && hasDigits(relativeName)) setErrors({ relName: t('nameDigits') })
    // Дата рождения набрана не вся: что не так, уже написано под полем
    else if (who === 'new' && relative.birthUnfinished) return
    else if (askOwnName && (!name.trim() || hasDigits(name))) setErrors({ name: t(name.trim() ? 'nameDigits' : 'nameRequired') })
    else if (!phone) setErrors({ phone: t('phoneRequired') })
    else if (!consent) setErrors({ consent: t('consentRequired') })
    else {
      setErrors({})
      send.mutate()
    }
  }
  const err = (key: string) => errors[key] && <p className="error" role="alert">{errors[key]}</p>
  return (
    <div className="contacts-step time-ask">
      <TimeWishFields t={t} lang={lang} length={daysOf(me)} value={wish} onChange={(v) => { setWish(v); setErrors({}) }} />
      {err('date')}
      {err('comment')}
      <WhoField ctx={ctx} who={who} onChange={(w) => { setWho(w); setErrors({}) }} />
      {who === 'new' && <RelativeFields ctx={ctx} value={relative} errors={errors} onChange={(r) => { setRelative(r); setErrors({}) }} />}
      {askOwnName && <label className="field"><span>{who === 'self' ? t('patientName') : t('yourName')}</span>
        <input value={name} maxLength={200} autoComplete="name" onChange={(e) => { setName(e.target.value); setErrors({}) }} /></label>}
      {err('name')}
      <OwnPhone ctx={ctx} self={who === 'self'} phone={phone} sharing={sharing} onShare={sharePhone} />
      {err('phone')}
      <Consent ctx={ctx} self={who === 'self'} name={relativeName} checked={consent} onChange={(v) => { setConsent(v); setErrors({}) }} />
      {err('consent')}
      {err('form')}
      <MainButton busy={send.isPending} onClick={submit} text={t('askSend')} />
    </div>
  )
}
