import { type Schemas } from '../api/client'

type Me = Schemas['BookingViewsMe']

/** Врачи-галочки: ассистент помогает одному или нескольким. */
export function DoctorChecks({ me, value, onChange }: { me: Me; value: number[]; onChange: (ids: number[]) => void }) {
  const doctors = (me.doctors ?? []).filter((d) => d.active !== false)
  return (
    <fieldset className="checks" aria-label="Каким врачам помогает">
      <legend>Каким врачам помогает</legend>
      {doctors.map((d) => (
        <label key={d.id} className="check">
          <input type="checkbox" checked={value.includes(d.id)}
            onChange={(e) => onChange(e.target.checked ? [...value, d.id] : value.filter((x) => x !== d.id))} /> {d.fullName}
        </label>
      ))}
    </fieldset>
  )
}
