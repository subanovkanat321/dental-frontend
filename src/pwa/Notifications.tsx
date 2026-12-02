import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'

import { api, ApiError, unwrap } from '../api/client'
import { telegram } from '../lib/telegram'
import { connectedHere, pushSupport } from './push'
import { PUSH_KEY, useEnablePush, type PushView } from './useEnablePush'
import './pwa.css'

/**
 * «Я → Уведомления» (своё имя внизу меню): куда присылать уведомления — в Telegram (как раньше) или в
 * установленное приложение (Web Push). Каждое уведомление сервер шлёт ровно в одно место — то,
 * что выбрано (DoctorNotifier.deliver бэкенда); не дошло в приложение — уйдёт в Telegram.
 */
export function Notifications() {
  if (telegram()) {
    return (
      <Section>
        <p>Вы в Telegram — уведомления приходят сюда, в бот. Чтобы получать их в приложении, установите его
          («Установить приложение» в том же меню «Я») и выберите там «В приложение».</p>
      </Section>
    )
  }
  return <NotificationsBody />
}

function Section({ children }: { children: React.ReactNode }) {
  return (
    <section className="settings-group" aria-label="Уведомления">
      <div className="card-block pwa-install">{children}</div>
    </section>
  )
}

function NotificationsBody() {
  const client = useQueryClient()
  const view = useQuery({ queryKey: PUSH_KEY, queryFn: () => unwrap(api.GET('/api/push')) })
  const support = pushSupport()
  const { enable, allowed, busy: enabling, error, setError } = useEnablePush()
  // Подписан ли этот браузер: уведомления идут на устройства из подписок, а не «куда-то»
  const [here, setHere] = useState(false)
  const [testing, setTesting] = useState(false)
  const busy = enabling || testing
  const [test, setTest] = useState<string | null>(null)

  useEffect(() => {
    let alive = true
    void connectedHere().then((s) => { if (alive) setHere(s) })
    return () => { alive = false }
  }, [])

  if (view.isPending) return null
  // Приложение для iPhone из App Store: своих уведомлений пока нет (src/native/push.ts) — честно говорим, куда они идут
  if (support === 'native-later') {
    return (
      <Section>
        <p>Уведомления о записях, переносах и вопросах пациентов приходят в Telegram — от бота клиники.</p>
        <p className="hint">Уведомления в приложение Tish для iPhone появятся в следующей версии.</p>
      </Section>
    )
  }
  const native = support === 'native'
  // Ключей нет на сервере — выбора нет, всё в Telegram: так и говорим, а не пустая страница с одним заголовком
  if (!view.data?.enabled || (native ? !view.data.nativePush : !view.data.publicKey)) {
    return (
      <Section>
        <p>Уведомления о записях, переносах и вопросах пациентов приходят в Telegram — от бота клиники.</p>
        <p className="hint">Уведомления в установленное приложение здесь пока не включены.</p>
      </Section>
    )
  }
  const data = view.data
  const publicKey = view.data.publicKey ?? null
  const app = data.channel === 'APP'
  const devices = data.devices ?? []
  // Вход по SMS: Telegram нет — только приложение; не включил — о записях узнает администратор
  const noTelegram = data.noTelegram === true
  const fallback = 'Включите уведомления приложения, иначе сообщения о записях получит руководитель.'

  const save = (next: PushView) => client.setQueryData(PUSH_KEY, next)

  const toTelegram = async () => {
    setError(null)
    setTest(null)
    try {
      save(await unwrap(api.PUT('/api/push/channel', { body: { channel: 'TELEGRAM' } })))
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Не сохранилось — проверьте интернет')
    }
  }

  // Разрешение браузер спрашивает только из нажатия: enable зовёт requestPermission первым делом
  const toApp = async () => {
    setTest(null)
    if (await enable(publicKey)) setHere(true)
  }

  const sendTest = async () => {
    setTest(null)
    setTesting(true)
    try {
      const result = await unwrap(api.POST('/api/push/test'))
      // Куда ушло — по именам устройств: сразу видно, подключён ли, например, ноутбук
      const where = devices.length ? `: ${devices.join(', ')}` : ''
      const count = result.sent
      setTest(count ? `Отправили на ${count} ${plural(count, 'устройство', 'устройства', 'устройств')}${where} — уведомление придёт через пару секунд. Нет на каком-то — подключите его в этом разделе на нём самом.`
        : 'Не дошло ни на одно устройство. Подключите это устройство ещё раз.')
    } catch (e) {
      setTest(e instanceof ApiError ? e.message : 'Не отправилось — проверьте интернет')
    } finally {
      setTesting(false)
    }
  }

  let status
  if (support === 'ios-install') {
    status = <p>На iPhone уведомления приходят только в установленное приложение (iOS 16.4 и новее): добавьте Tish
      на экран «Домой» (пункт «Установить приложение» в том же меню), откройте его с иконки и включите здесь.</p>
  } else if (support === 'unsupported') {
    status = <p>{noTelegram ? 'Этот браузер не умеет уведомления — сообщения о записях получит руководитель.'
      : 'Этот браузер не умеет уведомления — они приходят в Telegram.'} Подойдут Chrome, Edge, Firefox,
      Safari на Mac, а на iPhone — приложение с экрана «Домой».</p>
  } else if (allowed === 'denied' && native) {
    status = <p className="pwa-warn">🚫 Уведомления для Tish запрещены в телефоне. Разрешите: «Настройки» телефона →
      «Приложения» → Tish → «Уведомления». Потом нажмите «В приложение» ещё раз.</p>
  } else if (allowed === 'denied') {
    status = <p className="pwa-warn">🚫 Уведомления для Tish запрещены в браузере. Разрешите: значок слева от адреса
      (🔒) → «Уведомления» → «Разрешить»; в приложении на телефоне — «Настройки» телефона → Tish → «Уведомления».
      Потом нажмите «В приложение» ещё раз.</p>
  } else if (app && here && allowed === 'granted') {
    status = (
      <>
        <p className="pwa-ok">{noTelegram ? 'Работает ✓ Уведомления приходят в приложение.'
          : 'Работает ✓ Уведомления приходят в приложение, в Telegram их больше не будет.'}</p>
        {devices.length > 1 && <p className="hint">Устройства: {devices.join(', ')}.</p>}
        <div className="actions">
          <button type="button" className="btn" disabled={busy} onClick={() => void sendTest()}>🔔 Отправить проверочное</button>
        </div>
        {test && <p role="status">{test}</p>}
      </>
    )
  } else if (app) {
    status = (
      <>
        {devices.length > 0
          ? <p>Уведомления приходят на: {devices.join(', ')}. Это устройство не подключено.</p>
          : <p className="pwa-warn">{noTelegram ? `⚠️ ${fallback}` : '⚠️ Ни одно устройство не подключено — пока уведомления идут в Telegram.'}</p>}
        <div className="actions">
          <button type="button" className="btn primary" disabled={busy} onClick={() => void toApp()}>
            {noTelegram && !devices.length ? 'Включить уведомления' : 'Подключить это устройство'}</button>
        </div>
      </>
    )
  }

  return (
    <Section>
      {noTelegram ? <p className="hint">Вы входите без Telegram — уведомления приходят только в приложение. {fallback}</p> : (
        <div className="field"><span>Куда присылать</span>
          <div className="segments" role="group" aria-label="Куда присылать уведомления">
            <button type="button" aria-pressed={!app} disabled={busy} onClick={() => void toTelegram()}>Telegram</button>
            <button type="button" aria-pressed={app} disabled={busy || (support !== 'ok' && !native)} onClick={() => { if (!(app && here)) void toApp() }}>В приложение</button>
          </div>
        </div>
      )}
      {status}
      {error && <p className="error" role="alert">{error}</p>}
      {!noTelegram && <p className="hint">Каждое уведомление приходит в одно место — туда, что выбрано здесь. Не дошло в приложение — придёт в Telegram.</p>}
    </Section>
  )
}

/** 1 устройство, 2 устройства, 5 устройств */
function plural(n: number, one: string, few: string, many: string): string {
  const d = n % 10
  const h = n % 100
  if (d === 1 && h !== 11) return one
  if (d >= 2 && d <= 4 && (h < 12 || h > 14)) return few
  return many
}
