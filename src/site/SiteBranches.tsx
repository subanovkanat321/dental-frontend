import { LineIcon } from '../layout/LineIcon'
import { withCity } from '../lib/clinicSearch'
import type { ClinicPage } from './web'

/**
 * Другие филиалы клиники (ADR 0021 бэкенда) — перед формой записи: человек сначала выбирает, куда ему ближе. Каждый филиал —
 * своя страница со своими врачами и временем, поэтому это ссылки, а не переключатель. Адрес — с городом впереди, если в
 * адресе его нет: филиалы бывают в разных городах, а «ул. Ленина, 1» есть в каждом.
 */
export function SiteBranches({ name, address, city, branches, label }: {
  name: string; address?: string | null; city?: string | null; branches?: ClinicPage['branches']; label: string
}) {
  if (!branches?.length) return null
  const here = withCity(address, city)
  return (
    <nav className="cs-branches" aria-label={label}>
      <p>{label}</p>
      <ul>
        <li aria-current="page"><LineIcon name="pin" size={16} /><span><strong>{name}</strong>{here && <span>{here}</span>}</span></li>
        {branches.map((b) => {
          const where = withCity(b.address, b.city)
          return <li key={b.code}><a href={`/c/${b.code}`}><LineIcon name="pin" size={16} /><span><strong>{b.name}</strong>{where && <span>{where}</span>}</span></a></li>
        })}
      </ul>
    </nav>
  )
}
