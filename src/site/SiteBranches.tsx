import { LineIcon } from '../layout/LineIcon'
import type { ClinicPage } from './web'

/**
 * Другие филиалы клиники (ADR 0021 бэкенда) — перед формой записи: человек сначала выбирает, куда ему ближе. Каждый филиал —
 * своя страница со своими врачами и временем, поэтому это ссылки, а не переключатель.
 */
export function SiteBranches({ name, address, branches, label }: {
  name: string; address?: string | null; branches?: ClinicPage['branches']; label: string
}) {
  if (!branches?.length) return null
  return (
    <nav className="cs-branches" aria-label={label}>
      <p>{label}</p>
      <ul>
        <li aria-current="page"><LineIcon name="pin" size={16} /><span><strong>{name}</strong>{address && <span>{address}</span>}</span></li>
        {branches.map((b) => (
          <li key={b.code}><a href={`/c/${b.code}`}><LineIcon name="pin" size={16} /><span><strong>{b.name}</strong>{b.address && <span>{b.address}</span>}</span></a></li>
        ))}
      </ul>
    </nav>
  )
}
