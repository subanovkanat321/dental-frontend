import { useState } from 'react'

import type { Schemas } from '../api/client'
import { LOGO } from '../lib/logo'
import { initials, oldTeam } from './look'

/** Круглое фото автора; нет фото (или не загрузилось) — цветной кружок с инициалами; старое сообщение команды — логотип Tish. */
export function Avatar({ message: m }: { message: Schemas['CommunityServiceMessageView'] }) {
  const [broken, setBroken] = useState(false)
  if (oldTeam(m)) {
    return <img className="community-avatar logo" src={LOGO} alt="" width={32} height={32} />
  }
  if (m.authorPhotoUrl && !broken) {
    return <img className="community-avatar photo" src={m.authorPhotoUrl} alt="" width={32} height={32} loading="lazy" decoding="async"
      onError={() => setBroken(true)} />
  }
  return <span className="community-avatar" aria-hidden="true">{initials(m.authorName)}</span>
}
