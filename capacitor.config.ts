import type { CapacitorConfig } from '@capacitor/cli'

/**
 * Приложение Tish для Google Play и App Store (ADR 0010 бэкенда, docs/APPS.md) — обёртка Capacitor над сайтом.
 *
 * Приложение открывает сам https://tish.kg (server.url): тот же фронт, что в браузере и PWA, поэтому новая версия
 * приходит с сайта сразу, без выпуска в магазины. В само приложение вшит только экран «Нет связи» (native/www/error.html):
 * он показывается, когда сайт не открылся (нет интернета, Tish обновляется). Нативное — уведомления (FCM), «Назад» Android,
 * ссылки tish.kg/… в приложении (App Links / Universal Links), значок и заставка (src/native).
 *
 * Сборка: npx cap sync → Android Studio / Xcode, или .github/workflows/android.yml (вручную).
 * Проверить на своём бэкенде: CAP_SERVER_URL=http://192.168.1.10:5173 npx cap run android (cleartext — только так).
 */
const devUrl = process.env.CAP_SERVER_URL

const config: CapacitorConfig = {
  appId: 'kg.tish.app',
  appName: 'Tish',
  webDir: 'native/www',
  // Фон под страницей, пока она грузится, и под системными полосами — фирменный бирюзовый (tokens.css: --accent)
  backgroundColor: '#0E8A80',
  // «TishApp» в User-Agent: в журнале nginx и в отчётах об ошибках видно, что запрос из приложения магазина
  appendUserAgent: 'TishApp/1',
  server: {
    url: devUrl ?? 'https://tish.kg',
    cleartext: devUrl?.startsWith('http://') ?? false,
    errorPath: 'error.html',
  },
  android: {
    // Отладка WebView через chrome://inspect — только в debug-сборке (в release Capacitor выключает сам)
    webContentsDebuggingEnabled: false,
  },
  ios: {
    // Страница не уезжает под «чёлку»: отступы считает сама страница (src/native/start.ts)
    contentInset: 'never',
    // Меню «Скопировать/Поделиться» по долгому нажатию на ссылку — как в Safari
    allowsLinkPreview: false,
  },
  plugins: {
    SplashScreen: {
      // Заставка — пока грузится сайт; прячется сама: на экране «Нет связи» плагины Android недоступны
      launchShowDuration: 1500,
      launchAutoHide: true,
      backgroundColor: '#0E8A80',
      showSpinner: false,
    },
    SystemBars: {
      // Светлые значки на бирюзовой полосе статуса
      style: 'DARK',
    },
    StatusBar: {
      style: 'DARK',
      backgroundColor: '#0E8A80',
      overlaysWebView: false,
    },
    PushNotifications: {
      presentationOptions: ['badge', 'sound', 'alert'],
    },
  },
}

export default config
