import { useMutation, useQueryClient } from '@tanstack/react-query'

import { api, unwrap, type ApiError } from '../api/client'
import { formatPhone, shortDate } from '../lib/time'
import { openPlatformClinic } from '../lib/route'
import { openLink } from '../lib/telegram'
import { agoText, whatsappUrl } from '../lib/texts'
import { CalmRow } from '../patients/CalmList'
import { isFresh, STUCK_GROUPS, stuckFacts, stuckMessage, type Stuck } from './stuck'

/**
 * Новые клиники, которые не дошли до 10 записей, — под воронкой, по шагам, где остановились (2026-12-24, владелец: «где
 * клиники бросают после регистрации»). Строка открывает карточку клиники, «Написать» — WhatsApp с готовым текстом:
 * отправляет человек, сам Tish клиникам ничего не шлёт. Кому написали — отмечено, чтобы не написать дважды.
 */
export function StuckClinics({ clinics, nudged, moved }: { clinics: Stuck[]; nudged: number; moved: number }) {
  const groups = [
    ...STUCK_GROUPS.map((g) => ({ ...g, rows: clinics.filter((c) => c.step === g.step && !isFresh(c)) })),
    { title: 'Только появились', hint: 'Меньше двух суток — судить рано, но помочь начать самое время.', rows: clinics.filter((c) => isFresh(c)) },
  ]
  return (
    <div className="stuck-clinics">
      {nudged > 0 && <p>Написали: <b className="num">{nudged}</b> · после этого продвинулись: <b className="num">{moved}</b></p>}
      {clinics.length === 0 && <p className="tone-ok">Все новые клиники дошли до 10 записей.</p>}
      {groups.map(({ rows, ...g }) => {
        if (rows.length === 0) return null
        return (
          <section key={g.title} className="calm-day" aria-label={g.title}>
            <h3>{g.title}<span className="hint num"> · {rows.length}</span></h3>
            <p className="hint small">{g.hint}</p>
            <ul className="calm-list" aria-label={g.title}>
              {rows.map((c) => <StuckRow key={c.clinicId} c={c} />)}
            </ul>
          </section>
        )
      })}
    </div>
  )
}

function StuckRow({ c }: { c: Stuck }) {
  const client = useQueryClient()
  const mark = useMutation<unknown, ApiError, boolean>({
    mutationFn: (on) => {
      const params = { path: { id: c.clinicId } }
      return on ? unwrap(api.POST('/api/platform/clinics/{id}/nudge', { params }))
        : unwrap(api.DELETE('/api/platform/clinics/{id}/nudge', { params }))
    },
    onSuccess: () => client.invalidateQueries({ queryKey: ['platform-analytics'] }),
  })
  const contact = [c.contactName, c.contactPhone ? formatPhone(c.contactPhone) : null].filter(Boolean).join(' · ')
  const facts = [stuckFacts(c), contact].filter(Boolean)
  const write = () => {
    openLink(whatsappUrl(c.contactPhone!, stuckMessage(c)))
    mark.mutate(true)
  }
  return (
    <CalmRow open={() => openPlatformClinic(c.clinicId)} name={c.name} sub={`с ${shortDate(c.createdAt ?? '')} · ${c.city}`}
      action={c.contactPhone
        ? <button type="button" className={c.nudgedAt ? 'btn ghost' : 'btn'} aria-label={`Написать в WhatsApp: ${c.name}`} disabled={mark.isPending}
            onClick={write}>{c.nudgedAt ? 'Ещё раз' : 'Написать'}</button>
        : undefined}>
      {(facts.length > 0 || c.nudgedAt || mark.error) && (
        <div>
          {facts.map((f) => <p key={f} className="hint small">{f}</p>)}
          {c.nudgedAt && <p className="small"><span className="tone-ok">✓ Написали {agoText(c.nudgedAt)}</span> · <button type="button" className="link"
            aria-label={`Не написали: ${c.name}`} disabled={mark.isPending} onClick={() => mark.mutate(false)}>не отправили</button></p>}
          {mark.error && <p className="error" role="alert">Отметка не сохранилась: {mark.error.message}</p>}
        </div>
      )}
    </CalmRow>
  )
}
