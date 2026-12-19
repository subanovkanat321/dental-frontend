import { useState } from 'react'

import { download } from '../../lib/download'
import type { Lang } from '../i18n'
import type { CT } from './texts'

/**
 * «Моя выписка»: один PDF со всем, что пациент и так видит в кабинете (анкета, визиты с зубами, назначения врача) — чтобы
 * показать другому врачу или сохранить. Собирает сервер из его же данных; заметок врача и сумм в ней нет. Скачивание — тем же
 * входом, что и весь кабинет (в Telegram — подпись Mini App, в браузере — cookie).
 */
export function Extract({ t, lang }: { t: CT; lang: Lang }) {
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const get = () => {
    setBusy(true)
    setFailed(false)
    download(`/api/patient/documents/extract?lang=${lang}`, 'vypiska.pdf').catch(() => setFailed(true)).finally(() => setBusy(false))
  }
  return (
    <section className="cab-band" id="extract" aria-labelledby="cab-extract">
      <p className="cab-eyebrow">{t('extractEyebrow')}</p>
      <h2 id="cab-extract">{t('extractTitle')}</h2>
      <p className="cab-small">{t('extractHint')}</p>
      <button type="button" className="btn" disabled={busy} onClick={get}>{t('extractGet')}</button>
      {failed && <p className="cab-small" role="alert">{t('extractError')}</p>}
    </section>
  )
}
