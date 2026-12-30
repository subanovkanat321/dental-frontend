import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import { api, unwrap, type ApiError, type Schemas } from '../../api/client'
import { MainButton } from '../../lib/MainButton'
import { hasDigits } from '../../lib/personName'
import { haptic } from '../../lib/telegram'
import { errorText, formErrors, NO_RELATIVE, relativeBody, type Ctx, type Me } from './model'
import { callName } from './names'
import { PaPage } from './ui'
import { Consent, OwnPhone, RelativeFields } from './Who'
import { useSharePhone } from './useSharePhone'

/** «Добавить близкого» без записи: ребёнок, родитель, супруг — дальше его записывают с этого телефона. Дубли карточек ищет сервер. */
export function AddRelative({ ctx }: { ctx: Ctx }) {
  const { me, t, lang } = ctx
  const client = useQueryClient()
  const [relative, setRelative] = useState(NO_RELATIVE)
  const [phone, setPhone] = useState(me.phone ?? '')
  const [consent, setConsent] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const name = relative.fullName.trim()
  const { sharing, sharePhone } = useSharePhone(t, (fresh) => setPhone(fresh.phone ?? ''), (message) => setErrors(message ? { phone: message } : {}))
  const add = useMutation<Schemas['RelativesRelative'], ApiError>({
    mutationFn: () => unwrap(api.POST('/api/patient/relatives', { body: { consent: true, relative: relativeBody(relative) } })),
    onSuccess: (r) => {
      haptic('success')
      client.setQueryData<Me>(['me'], (old) => (old ? { ...old, relatives: [...(old.relatives ?? []).filter((x) => x.id !== r.id), r] } : old))
      void client.invalidateQueries({ queryKey: ['me'] })
      void client.invalidateQueries({ queryKey: ['patient-smile'] })
      ctx.up({ name: 'family' }, t('paAdded', { name: callName(r.fullName) }))
    },
    onError: (e) => {
      haptic('error')
      const next = formErrors(t, lang, e.fieldErrors)
      setErrors(Object.values(next).some(Boolean) ? next : { form: errorText(t, e, me.clinicContact) })
    },
  })
  const submit = () => {
    haptic('warning')
    if (!name || hasDigits(name)) setErrors({ relName: t(name ? 'nameDigits' : 'relativeNameRequired') })
    // Дата рождения набрана не вся: что не так, уже написано под полем
    else if (relative.birthUnfinished) return
    else if (!phone) setErrors({ phone: t('phoneRequired') })
    else if (!consent) setErrors({ consent: t('consentRequired') })
    else {
      setErrors({})
      add.mutate()
    }
  }
  return (
    <PaPage title={t('paAddTitle')} sub={t('paAddHint')} className="pa-narrow">
      <div className="pa-card">
        <RelativeFields ctx={ctx} value={relative} errors={errors} onChange={(r) => { setRelative(r); setErrors({}) }} />
        {/* Свой номер нужен, чтобы записи близкого приходили сюда; уже известен — не спрашиваем */}
        {(!me.phone) && <OwnPhone ctx={ctx} self={false} phone={phone} sharing={sharing} onShare={sharePhone} />}
        {errors.phone && <p className="error" role="alert">{errors.phone}</p>}
        <Consent ctx={ctx} self={false} name={name} checked={consent} onChange={(v) => { setConsent(v); setErrors({}) }} onPrivacy={() => ctx.go({ name: 'privacy' })} />
        {errors.consent && <p className="error" role="alert">{errors.consent}</p>}
        {errors.form && <p className="error" role="alert">{errors.form}</p>}
      </div>
      <MainButton text={t('paAddSubmit')} busy={add.isPending} onClick={submit} />
    </PaPage>
  )
}
