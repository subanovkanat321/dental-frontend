import { formatPhone, shortDate } from '../lib/time'
import { openPlatformClinic } from '../lib/route'
import { openLink } from '../lib/telegram'
import { whatsappUrl } from '../lib/texts'
import { CalmRow } from '../patients/CalmList'
import { isFresh, STUCK_GROUPS, stuckFacts, stuckMessage, type Stuck } from './stuck'

/**
 * Новые клиники, которые не дошли до 10 записей, — под воронкой, по шагам, где остановились (2026-12-24, владелец: «где
 * клиники бросают после регистрации»). Строка открывает карточку клиники, «Написать» — WhatsApp с готовым текстом:
 * отправляет человек, сам Tish клиникам ничего не шлёт.
 */
export function StuckClinics({ clinics }: { clinics: Stuck[] }) {
  if (clinics.length === 0) return <p className="tone-ok">Все новые клиники дошли до 10 записей.</p>
  const groups = [
    ...STUCK_GROUPS.map((g) => ({ ...g, rows: clinics.filter((c) => c.step === g.step && !isFresh(c)) })),
    { title: 'Только появились', hint: 'Меньше двух суток — судить рано, но помочь начать самое время.', rows: clinics.filter((c) => isFresh(c)) },
  ]
  return (
    <div className="stuck-clinics">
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
  const contact = [c.contactName, c.contactPhone ? formatPhone(c.contactPhone) : null].filter(Boolean).join(' · ')
  const facts = [stuckFacts(c), contact].filter(Boolean)
  return (
    <CalmRow open={() => openPlatformClinic(c.clinicId)} name={c.name} sub={`с ${shortDate(c.createdAt ?? '')} · ${c.city}`}
      action={c.contactPhone
        ? <button type="button" className="btn" aria-label={`Написать в WhatsApp: ${c.name}`}
            onClick={() => openLink(whatsappUrl(c.contactPhone!, stuckMessage(c)))}>Написать</button>
        : undefined}>
      {facts.length > 0 && <div>{facts.map((f) => <p key={f} className="hint small">{f}</p>)}</div>}
    </CalmRow>
  )
}
