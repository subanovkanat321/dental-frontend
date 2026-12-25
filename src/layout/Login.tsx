import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useState } from 'react'

import { LOGGED_OUT, loginConfig, WEB_CONFIG_KEY, webConfig } from '../api/client'
import { LAB_CABINET } from '../lib/brand'
import { Festive } from '../lib/Festive'
import { festiveHidden, newYearGreeting } from '../lib/season'
import { isLoginPath } from '../lib/route'
import { telegram } from '../lib/telegram'
import { InstallHint } from '../pwa/InstallHint'
import { PhoneLogin } from './PhoneLogin'
import { PasskeyLogin } from './PasskeyLogin'
import { passkeySupported } from '../lib/passkey'
import { Loading } from './Loading'
import { TelegramLogin } from './TelegramLogin'

/** Строка под заголовком — видна на компьютере (на телефоне экран входа короткий, как был). */
export const LEAD = 'Tish бесплатный: запись пациентов, расписание, карты, касса и склад — для всей клиники, на компьютере и в Telegram.'

/** Только что нажали «Выйти» в этой вкладке? Флаг читаем при открытии экрана, стираем после показа. */
function justLoggedOut(): boolean {
  try {
    return sessionStorage.getItem(LOGGED_OUT) === '1'
  } catch {
    return false
  }
}

/** Подсказка сразу после «Выйти»: вход закрыт; на общем компьютере — не сохранять пароль в браузере. */
function LoggedOutHint({ onClose }: { onClose: () => void }) {
  return (
    <div className="card-block logged-out" role="status">
      <p><strong>Вы вышли из Tish.</strong> Это общий компьютер?</p>
      <p>Не сохраняйте пароль в браузере, а если сохранили — удалите его в настройках браузера («Пароли»).</p>
      <p className="hint">Или входите в режиме инкогнито: браузер ничего не запомнит.</p>
      <button type="button" className="link" onClick={onClose}>Понятно</button>
    </div>
  )
}

/**
 * Страница входа на сайт — максимально просто (решения владельца 2026-11-25 и 2026-11-27), всего две вещи:
 * <ol>
 * <li>большая кнопка «Войти через Telegram» — главный способ (ссылка в бота и «Подтвердить вход» там, на компьютере —
 * ещё и QR-код; TelegramLogin). В Telegram (Mini App) вход сам, по initData, — кнопки там нет;</li>
 * <li>под ней — компактная форма «Логин или телефон» + «Пароль» + «Войти» и ссылка «Забыли пароль?» (PhoneLogin).</li>
 * </ol>
 * Если сотрудник добавил ключ в «Мой профиль» — ещё кнопка «Войти по отпечатку / Face ID» (PasskeyLogin, 2026-12-17):
 * только в браузере, который умеет passkey.
 * Входа по SMS-коду, через Google и ссылки «Другие способы входа» больше нет (2026-11-27). «Забыли пароль?» — код
 * в Telegram или на почту. Регистрация клиники — на /start (Telegram или почта), здесь её нет.
 */
export function Login() {
  const client = useQueryClient()
  const bot = useQuery({ queryKey: WEB_CONFIG_KEY, queryFn: webConfig, staleTime: Infinity })
  const [loggedOut, setLoggedOut] = useState(justLoggedOut)
  /** Ждём «Подтвердить вход» в боте — форму пароля прячем, чтобы не путать. */
  const [tgWaiting, setTgWaiting] = useState(false)
  const onWaiting = useCallback((w: boolean) => setTgWaiting(w), [])
  // Показали один раз: обновили страницу или вошли снова — подсказки уже нет
  useEffect(() => {
    try {
      sessionStorage.removeItem(LOGGED_OUT)
    } catch {
      // хранилище закрыто — нечего стирать
    }
  }, [])

  const entered = () => {
    // Вошли — в CRM с чистым адресом (/login → /)
    if (isLoginPath() || window.location.search) window.history.replaceState(null, '', `/${window.location.hash}`)
    void client.invalidateQueries({ queryKey: ['me'] })
  }
  const config = loginConfig(bot.data)
  const viaTelegram = !!config?.telegramLogin && !telegram()
  // Вход по отпечатку / Face ID — дополнительный: сервер настроен и браузер умеет (не Telegram, не приложение из магазина)
  const viaPasskey = !!config?.passkeyLogin && passkeySupported()
  // Праздничное слово под Тишкой — в те же даты, что новогодний узор; скрыл оформление у себя — и его нет
  const greeting = festiveHidden() ? null : newYearGreeting()
  return (
    <div className="center login staff-login">
      <Festive />
      <div className="login-card">
        {/* Компьютер (от 900px) — две колонки: слева Тишка и о Tish, справа Telegram и форма; телефон — одной колонкой, как был */}
        <div className="login-intro">
          <img src={`${import.meta.env.BASE_URL}tishka.svg`} alt="Тишка — талисман Tish" width={147} height={140} />
          {greeting && <p className="login-festive">{greeting}</p>}
          {loggedOut && <LoggedOutHint onClose={() => setLoggedOut(false)} />}
          <h1>Вход для клиники</h1>
          <p className="login-lead">{LEAD}</p>
          <a className="login-about" href="/about">Подробнее о Tish →</a>
          {/* В приложении адресной строки нет: без ссылки техник сюда попадал и упирался. Сначала ссылка стояла мелко в самом
              низу — владелец её не нашёл (2026-12-25: «нигде нету регистрация или вход»), теперь — сразу под заголовком,
              на первом экране; вход и регистрация лаборатории — на самой /l */}
          <a className="login-about login-lab" href={LAB_CABINET}>Зубной техник? Кабинет лаборатории →</a>
        </div>
        <div className="login-main">
          {bot.isPending && <Loading />}
          {bot.isSuccess && !config && <p className="error">Вход сейчас недоступен: сервер не настроен или не отвечает. Обновите страницу через минуту.</p>}
          {viaTelegram && <TelegramLogin onDone={entered} onWaiting={onWaiting} />}
          {config && !tgWaiting && (
            <>
              {viaPasskey && <PasskeyLogin onDone={entered} />}
              {viaTelegram && <p className="login-or"><span>или логин и пароль</span></p>}
              <PhoneLogin onDone={entered} telegram={config.telegramCode} password={config.passwordLogin}
                mail={config.mailCode} secondary={viaTelegram} />
            </>
          )}
          <InstallHint />
          <p className="hint small">Пациенты записываются через бота в Telegram: <a href="/clinics">выбрать клинику</a></p>
        </div>
      </div>
    </div>
  )
}
