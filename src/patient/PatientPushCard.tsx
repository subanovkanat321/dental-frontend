import { useEffect, useState } from 'react'

import { LineIcon } from '../layout/LineIcon'
import { ApiError } from '../api/client'
import { nativePushOn } from '../native/push'
import { telegram } from '../lib/telegram'
import { pushSupport } from '../pwa/push'
import { registerServiceWorker } from '../pwa/pwa'
import type { T } from './i18n'
import { disablePush, enablePush, pushStatus, type PatientPushView } from './patientPush'

/**
 * «🔔 Включить уведомления» — пациенту, вошедшему на сайте или в приложении (me.patientLogin): подтверждение, перенос,
 * отказ и напоминание о приёме приходят на телефон. В Telegram Mini App карточки нет — там пишет бот. Небольшая карточка:
 * выключено — строка и кнопка; включено — одна строка и «Выключить»; iPhone в Safari — как добавить на экран «Домой»
 * (push на iPhone — только у такого приложения, iOS 16.4+). Сервер без ключей, браузер без push — ничего не показываем.
 */
export function PatientPushCard({ t, patientLogin }: { t: T; patientLogin?: boolean }) {
  const shown = !!patientLogin && !telegram()
  const support = pushSupport()
  const [view, setView] = useState<PatientPushView | null>(null)
  const [denied, setDenied] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!shown || (support !== 'ok' && support !== 'native')) return
    // Service worker принимает push (src/pwa/sw.js); в сборке для разработки и в Telegram не регистрируется
    if (support === 'ok') registerServiceWorker()
    let alive = true
    void pushStatus().then((v) => { if (alive) setView(v) }).catch(() => {})
    return () => { alive = false }
  }, [shown, support])

  if (!shown) return null
  if (support === 'ios-install') {
    return (
      <section className="booking-card push-card" aria-label={t('pushTitle')}>
        <p className="pa-with-ico"><LineIcon name="bell" size={18} /><strong>{t('pushTitle')}</strong></p>
        <p className="hint">{t('pushIos')}</p>
      </section>
    )
  }
  if (!view) return null
  const available = support === 'native' ? nativePushOn(view) : view.enabled
  if (!available) return null

  const run = async (action: () => Promise<PatientPushView | 'denied' | null>) => {
    setError('')
    setBusy(true)
    try {
      const result = await action()
      if (result === 'denied') setDenied(true)
      else if (result) setView(result)
      else setView({ ...view, here: false })
    } catch (e) {
      setError(e instanceof ApiError ? e.message : t('pushError'))
    } finally {
      setBusy(false)
    }
  }

  if (view.here) {
    return (
      <section className="booking-card push-card on" aria-label={t('pushTitle')}>
        <p role="status" className="pa-with-ico"><LineIcon name="bell" size={18} />{t('pushOn')}</p>
        {error && <p className="error" role="alert">{error}</p>}
        <button type="button" className="link" disabled={busy} onClick={() => void run(disablePush)}>{t('pushOff')}</button>
      </section>
    )
  }
  return (
    <section className="booking-card push-card" aria-label={t('pushTitle')}>
      <p className="hint">{t('pushHint')}</p>
      {denied && <p className="error" role="alert">{t('pushDenied')}</p>}
      {error && <p className="error" role="alert">{error}</p>}
      <button type="button" className="btn" disabled={busy} onClick={() => void run(() => enablePush(view))}>{t('pushEnable')}</button>
    </section>
  )
}
