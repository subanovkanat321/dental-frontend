import { LineIcon } from '../../layout/LineIcon'
import type { T } from '../i18n'
import { prepKeys, prepKind } from './prepare'
import './care.css'

/** «Как подготовиться» в карточке ближайшей записи: сворачиваемый список советов по виду услуги. Тексты — общие, не назначения врача. */
export function PrepareTips({ t, service }: { t: T; service: string | null | undefined }) {
  return (
    <details className="prep-tips">
      <summary><LineIcon name="note" size={18} />{t('prepTitle')}</summary>
      <ul>{prepKeys(prepKind(service)).map((k) => <li key={k}>{t(k)}</li>)}</ul>
      <p className="hint">{t('prepNote')}</p>
    </details>
  )
}
