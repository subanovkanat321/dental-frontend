import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import { api, unwrap, type ApiError } from '../../api/client'
import { LineIcon } from '../../layout/LineIcon'
import { Loading } from '../../layout/Loading'
import { MainButton } from '../../lib/MainButton'
import { haptic } from '../../lib/telegram'
import { dateOf, slotInstant, todayIn } from '../../lib/time'
import { bookingDays, whenAt } from '../i18n'
import { DayStrip, SlotGrid } from '../SlotPicker'
import { minutesOf } from '../slots'
import { daysOf, errorText, patchBooking, type Booking, type Ctx, type Me } from './model'
import { PaPage } from './ui'
import { lower } from './when'

/** Перенос записи (своей или ребёнка): другой день и время у того же врача; новое время врач подтвердит. */
export function Move({ ctx, b }: { ctx: Ctx; b: Booking }) {
  const { me, t, lang } = ctx
  const client = useQueryClient()
  // День записи — если он есть в ленте; запись дальше ленты (или в прошлом) — первый день ленты
  const [date, setDate] = useState(() => {
    const days = bookingDays(lang, todayIn(), daysOf(me)).map((d) => d.date)
    const day = dateOf(b.startAt!)
    return days.includes(day) ? day : days[0]!
  })
  const [chosen, setChosen] = useState('')
  const [error, setError] = useState('')
  const slots = useQuery({
    queryKey: ['patient-reschedule-slots', b.id, date],
    queryFn: () => unwrap(api.GET('/api/patient/booking/slots', { params: { query: { date, appointmentId: b.id } } })),
  })
  const move = useMutation<Booking, ApiError>({
    mutationFn: () => unwrap(api.POST('/api/patient/booking/reschedule', { body: { startAt: slotInstant(date, minutesOf(chosen)), appointmentId: b.id } })),
    onSuccess: (moved) => {
      haptic('success')
      client.setQueryData<Me>(['me'], (old) => (old ? patchBooking(old, b.id, () => moved) : old))
      ctx.up({ name: 'booking', id: b.id }, t('moved'))
    },
    onError: (e) => {
      haptic('error')
      if (e.code === 'time-taken') {
        setError(t('taken'))
        setChosen('')
        void slots.refetch()
      } else setError(errorText(t, e, me.clinicContact))
    },
  })
  return (
    <PaPage title={t('moveTitle')} sub={t('moveNow', { when: lower(whenAt(lang, b.startAt!)) })} className="pa-narrow">
      {b.self === false && <p className="pa-tag who-line"><LineIcon name="user" size={15} />{b.patientName}</p>}
      <div className="field"><span>{t('day')}</span>
        <DayStrip t={t} lang={lang} length={daysOf(me)} date={date} onPick={(d) => { setDate(d); setChosen(''); setError('') }} /></div>
      <div className="field"><span>{t('time')}</span>
        {error && <p className="error" role="alert">{error}</p>}
        {slots.isPending ? <Loading text={t('loading')} offlineText={t('offlineWait')} /> : slots.error ? <p className="error">{errorText(t, slots.error, me.clinicContact)}</p>
          : <SlotGrid key={date} t={t} lang={lang} slots={slots.data} chosen={chosen} onPick={(time) => { setChosen(time); setError('') }}
            empty={slots.data.dayOff ? t('otherDay') : slots.data.workingDay ? t('noFree') : t('dayOff')} />}
      </div>
      <MainButton text={t('move')} busy={move.isPending} onClick={() => (chosen ? move.mutate() : setError(t('pickTime')))} />
    </PaPage>
  )
}
