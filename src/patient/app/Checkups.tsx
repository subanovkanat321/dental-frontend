import { useMutation, useQueryClient } from '@tanstack/react-query'

import { LineIcon } from '../../layout/LineIcon'
import { api, unwrap, type ApiError } from '../../api/client'
import { haptic } from '../../lib/telegram'
import { dateOf } from '../../lib/time'
import { dateYear, monthTitle, whenAt } from '../i18n'
import { useInClinic, useSmile } from './data'
import { errorText, type Ctx } from './model'
import { callName } from './names'
import type { Checkup, Smile } from './people'
import { PaAvatar, PaCard } from './ui'
import { lower } from './when'

/** Профилактические осмотры: себе и семье — когда были, когда пора, «Записаться»; и напоминание ботом (только с согласия). */
export function Checkups({ ctx }: { ctx: Ctx }) {
  const { me, t } = ctx
  const client = useQueryClient()
  const smile = useSmile().data
  const open = useInClinic(ctx)
  const remind = useMutation<unknown, ApiError, boolean>({
    mutationFn: (enabled) => unwrap(api.PUT('/api/patient/smile/reminders', { body: { enabled } })),
    onSuccess: (_r, enabled) => {
      haptic('success')
      client.setQueryData<Smile>(['patient-smile'], (old) => (old ? { ...old, reminders: enabled } : old))
    },
    onError: () => haptic('error'),
  })
  const list = smile?.checkups ?? []
  if (!smile || !list.length) return null
  const book = (c: Checkup) => (c.canBook || c.current
    ? open.mutate({ clinicId: c.clinicId, here: c.current, to: { name: 'book', forName: c.self ? undefined : c.name } }) : ctx.go({ name: 'find' }))
  const error = open.error ?? remind.error
  return (
    <PaCard title={t('paCheckups')} icon="calendar" tone="visits">
      <ul className="pa-strip">
        {list.map((c, i) => <CheckupRow key={`${c.clinicId ?? 0}-${c.name ?? i}`} ctx={ctx} c={c} n={i} busy={open.isPending} onBook={() => book(c)} />)}
      </ul>
      <label className="pa-toggle">
        <span><strong>{t('paRemind')}</strong><span className="pa-hint">{t('paRemindHint')}</span></span>
        <input type="checkbox" role="switch" checked={smile.reminders} disabled={remind.isPending} onChange={(e) => remind.mutate(e.target.checked)} />
      </label>
      {error && <p className="error" role="alert">{errorText(t, error, me.clinicContact)}</p>}
    </PaCard>
  )
}

/** Один человек: когда был, когда пора. */
function CheckupRow({ ctx, c, n, busy, onBook }: { ctx: Ctx; c: Checkup; n: number; busy: boolean; onBook: () => void }) {
  const { t, lang } = ctx
  const name = c.self ? t('forMe') : callName(c.name)
  const can = c.canBook || c.current
  return (
    <li>
      <PaAvatar name={c.self ? ctx.me.fullName : c.name} n={n} />
      <span className="pa-row-text">
        <strong>{name}</strong>
        <span className="pa-hint">{c.lastVisit ? t('smileLast', { date: dateYear(lang, dateOf(c.lastVisit)), clinic: c.clinicName ?? '' }) : t('smileNever')}</span>
        {c.state === 'BOOKED' && c.bookedAt ? <span className="pa-tag is-ok"><LineIcon name="calendar" size={14} />{t('smileBooked', { when: lower(whenAt(lang, c.bookedAt)) })}</span>
          : c.state === 'DUE' ? <span className="pa-tag is-wait"><LineIcon name="bell" size={14} />{c.dueOn ? t('smileDueSince', { date: dateYear(lang, c.dueOn) }) : t('smileDue')}</span>
            : c.state === 'LATER' && c.dueOn ? <span className="pa-hint">{t('smileLater', { month: lower(monthTitle(lang, c.dueOn)), months: c.months ?? '' })}</span> : null}
        {(c.state === 'DUE' || c.state === 'NEW') && (
          <button type="button" className="btn small" disabled={busy} aria-label={can ? t('paBookOf', { name }) : undefined} onClick={onBook}>{can ? t('smileBook') : t('smileFind')}</button>
        )}
      </span>
    </li>
  )
}
