import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'

import { api, botUsername, unwrap, webConfig, WEB_CONFIG_KEY } from '../../api/client'
import { openLink, telegram } from '../../lib/telegram'
import { telegramHears } from '../../lib/telegramBridge'
import type { T } from '../i18n'
import type { Me } from './model'

/** Ждём номер в /api/patient/me: tries раз через every мс. @return пришёл */
async function waitPhone(tries: number, every: number, onPhone: (fresh: Me) => void): Promise<boolean> {
  for (let i = 0; i < tries; i += 1) {
    await new Promise((r) => setTimeout(r, every))
    try {
      const fresh = await unwrap(api.GET('/api/patient/me'))
      if (fresh.phone) {
        onPhone(fresh)
        return true
      }
    } catch {
      // повторим
    }
  }
  return false
}

/**
 * Телефон — из Telegram: requestContact отдаёт номер боту, сервер сохраняет, ждём его в /api/patient/me.
 * В браузере и приложении Tish (вход «через Telegram», ADR 0011 бэкенда) requestContact нет, а бывает, что и в окне бота
 * Telegram страницу не слышит (lib/telegramBridge): открываем бота по ссылке «?start=pphone» — он присылает кнопку
 * «📱 Поделиться номером», номер подтверждает сам Telegram; ждём его здесь до 2 минут.
 * Поля для номера руками нет: чужой номер не подставить, а сервер и так берёт номер только из Telegram.
 * @param onPhone номер пришёл (и имя из Telegram, если есть)
 * @param onError текст ошибки на языке пациента; '' — ошибок нет (начали заново)
 */
export function useSharePhone(t: T, onPhone: (fresh: Me) => void, onError: (message: string) => void) {
  const [sharing, setSharing] = useState(false)
  // Имя бота — заранее: окно Telegram открываем прямо по нажатию, иначе браузер его заблокирует
  const bot = useQuery({ queryKey: WEB_CONFIG_KEY, queryFn: webConfig, staleTime: Infinity, enabled: !(telegram() && telegramHears()), select: botUsername })
  const viaBot = async () => {
    if (!bot.data) {
      onError(t('openFromBot'))
      return
    }
    openLink(`https://t.me/${bot.data}?start=pphone`)
    setSharing(true)
    onError(t('phoneInBot'))
    const got = await waitPhone(60, 2000, (fresh) => { onError(''); onPhone(fresh) })
    setSharing(false)
    if (!got) onError(t('phoneLost'))
  }
  const sharePhone = () => {
    onError('')
    const app = telegramHears() ? telegram() : null
    if (!app) {
      void viaBot()
      return
    }
    if (!app.requestContact) {
      onError(t('openFromBot'))
      return
    }
    // requestContact — с Bot API 6.9: на старом Telegram вызов молча не срабатывает или падает
    if (app.isVersionAtLeast && !app.isVersionAtLeast('6.9')) {
      onError(t('oldTelegram'))
      return
    }
    const received = async (shared: boolean) => {
      if (!shared) {
        onError(t('needPhone'))
        return
      }
      setSharing(true)
      const got = await waitPhone(10, 800, onPhone)
      setSharing(false)
      if (!got) onError(t('phoneLost'))
    }
    try {
      app.requestContact((shared) => void received(shared))
    } catch {
      onError(t('oldTelegram'))
    }
  }
  return { sharing, sharePhone }
}
