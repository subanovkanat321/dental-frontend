import { useState } from 'react'

import { LineIcon } from '../../layout/LineIcon'
import { download } from '../../lib/download'
import type { CT } from '../cabinet/texts'
import type { Lang } from '../i18n'
import { PaCard } from './ui'

/**
 * «Моя выписка»: один PDF со всем, что пациент и так видит (анкета, визиты с зубами, назначения врача) — чтобы показать другому
 * врачу или сохранить. Собирает сервер из его же данных; заметок врача и сумм в ней нет. Скачивание — тем же входом, что и всё
 * приложение (в Telegram — подпись Mini App, в браузере — cookie).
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
    <PaCard title={t('extractTitle')} icon="doc" tone="clinics" hint={t('extractHint')} className="pa-extract">
      <button type="button" className="btn" disabled={busy} onClick={get}><LineIcon name="download" size={18} />{t('extractGet')}</button>
      {failed && <p className="error" role="alert">{t('extractError')}</p>}
    </PaCard>
  )
}
