import { logout } from '../../api/client'
import { ask } from '../../lib/confirm'
import type { T } from '../i18n'
import { disablePush } from '../patientPush'

/** «Выйти» на этом устройстве — с подтверждением. Сначала гасим уведомления устройства: следующий человек на нём не получит чужих. */
export function leave(t: T) {
  void ask(t('logoutAsk'), { ok: t('logout'), cancel: t('stay'), danger: true })
    .then((ok) => {
      if (ok) void disablePush().catch(() => null).then(() => logout()).finally(() => window.location.assign('/my'))
    })
}
