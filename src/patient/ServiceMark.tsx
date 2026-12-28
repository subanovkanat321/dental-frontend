import { LineIcon } from '../layout/LineIcon'
import type { Mark } from './marks'

/** Плитка со значком услуги или причины визита. */
export function ServiceMark({ mark, size = 22 }: { mark: Mark; size?: number }) {
  return <span className={`svc-mark tone-${mark.tone}`} aria-hidden="true"><LineIcon name={mark.icon} size={size} /></span>
}
