/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import cssHasPseudo from 'css-has-pseudo'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import type { Declaration } from 'postcss'
import { defineConfig, type Plugin } from 'vite'

import { wakeWorker } from './vite.wake'

// Бэкенд (subanovkanat321/dental) на ноутбуке: ./mvnw spring-boot:run
const backend = process.env.DENTAL_BACKEND ?? 'http://localhost:8080'

/**
 * Service worker (PWA, src/pwa/sw.js) → dist/sw.js с версией сборки: хеш имён всех файлов сборки
 * (в них хеш содержимого) и самого шаблона. Поменялся код — поменялся sw.js, браузер ставит новую
 * версию и CRM предлагает «Обновить». Только в сборке: в npm run dev service worker не нужен.
 */
function serviceWorker(): Plugin {
  return {
    name: 'tish-service-worker',
    apply: 'build',
    generateBundle(_options, bundle) {
      const template = readFileSync(resolve(import.meta.dirname, 'src/pwa/sw.js'), 'utf8')
      const version = createHash('sha256').update(Object.keys(bundle).sort().join('\n')).update(template).digest('hex').slice(0, 12)
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: template.replace('__SW_VERSION__', version) })
    },
  }
}

/** Версия сборки для pwa/version.ts: хеш имён JS и CSS сборки (в них хеш содержимого). */
function buildVersion(bundle: Record<string, unknown>): string {
  const files = Object.keys(bundle).filter((name) => /^assets\/.+\.(js|css)$/.test(name)).sort()
  return createHash('sha256').update(files.join('\n')).digest('hex').slice(0, 12)
}

/**
 * Версия сборки → dist/version.json и `<meta name="tish-version">` в index.html (одна и та же: считается
 * из одних файлов). Открытая вкладка, PWA и Mini App в Telegram сверяют их (pwa/version.ts) и тихо
 * обновляются на новую версию. nginx отдаёт version.json без кэша.
 */
function versionFile(): Plugin {
  const PLACEHOLDER = '__TISH_VERSION__'
  return {
    name: 'tish-version',
    apply: 'build',
    // После плагина HTML Vite: в generateBundle index.html уже в сборке
    enforce: 'post',
    // Мета — с меткой: в момент обработки HTML ещё не все файлы сборки известны, версию ставим в generateBundle
    transformIndexHtml: {
      order: 'post',
      handler(html, ctx) {
        if (!ctx.filename.endsWith('/index.html') || ctx.filename.includes('/site/')) return html
        return { html, tags: [{ tag: 'meta', attrs: { name: 'tish-version', content: PLACEHOLDER }, injectTo: 'head' }] }
      },
    },
    generateBundle(_options, bundle) {
      const version = buildVersion(bundle)
      const index = bundle['index.html']
      if (index?.type !== 'asset' || typeof index.source !== 'string' || !index.source.includes(PLACEHOLDER)) {
        this.error('tish-version: нет index.html с меткой версии')
      }
      index.source = index.source.replace(PLACEHOLDER, version)
      this.emitFile({ type: 'asset', fileName: 'version.json', source: `${JSON.stringify({ version })}\n` })
    },
  }
}

/** Превью ссылки (Instagram, Telegram, WhatsApp): тексты одной страницы, которой делятся. */
export interface SharePage {
  /** Имя файла в dist: start → dist/start.html, nginx отдаёт его на tish.kg/start */
  file: string
  title: string
  ogTitle: string
  description: string
  url: string
}

/** Картинка превью — та же, что у сайта-визитки /about (public/about/og-about.jpg, 1200×630). */
const SHARE_IMAGE = { url: 'https://tish.kg/about/og-about.jpg', width: 1200, height: 630, alt: 'Tish: расписание клиники на компьютере и день врача в телефоне' }

/**
 * Адреса CRM-сборки, которыми делятся: регистрация (/start), вход (/login) и «Скачать Tish» (/app).
 * Роботы соцсетей JS не выполняют и видят только HTML — у index.html он общий («Tish CRM»).
 */
export const SHARE_PAGES: SharePage[] = [
  {
    file: 'start',
    title: 'Tish — попробовать бесплатно',
    ogTitle: 'Попробуйте Tish бесплатно — программа для стоматологии',
    description: 'Расписание, самозапись пациентов в Telegram, напоминания, медкарта, касса и склад. Регистрация за 2 минуты, бесплатно.',
    url: 'https://tish.kg/start',
  },
  {
    file: 'login',
    title: 'Вход в Tish',
    ogTitle: 'Вход в Tish — программа для стоматологии',
    description: 'Расписание, пациенты, касса и склад клиники — войдите по номеру телефона. Нет аккаунта? Регистрация за 2 минуты: tish.kg/start.',
    url: 'https://tish.kg/login',
  },
  {
    file: 'app',
    title: 'Tish на экране телефона',
    ogTitle: 'Tish на экране телефона — установите за минуту',
    description: 'Значок на главном экране, своё окно без адресной строки — как обычное приложение. Без магазинов приложений: новое появляется само.',
    url: 'https://tish.kg/app',
  },
]

const escapeHtml = (text: string) => text.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/** Метатеги превью: description, og:* и twitter:card. */
function shareTags(page: SharePage): string {
  const meta = (key: 'name' | 'property', name: string, content: string | number) => `<meta ${key}="${name}" content="${escapeHtml(String(content))}" />`
  return [
    meta('name', 'description', page.description),
    meta('property', 'og:title', page.ogTitle),
    meta('property', 'og:description', page.description),
    meta('property', 'og:type', 'website'),
    meta('property', 'og:url', page.url),
    meta('property', 'og:image', SHARE_IMAGE.url),
    meta('property', 'og:image:width', SHARE_IMAGE.width),
    meta('property', 'og:image:height', SHARE_IMAGE.height),
    meta('property', 'og:image:alt', SHARE_IMAGE.alt),
    meta('property', 'og:locale', 'ru_RU'),
    meta('property', 'og:site_name', 'Tish'),
    meta('name', 'twitter:card', 'summary_large_image'),
  ].join('\n    ')
}

/** Метатеги превью в index.html (общие, «Tish — программа для стоматологии»): их заменяем, а не дублируем. */
const SHARE_META = /[ \t]*<meta\s+(?:name|property)="(?:description|og:[^"]*|twitter:[^"]*)"[^>]*>[ \t]*\n?/g

/**
 * Готовый index.html сборки → HTML страницы, которой делятся: свой <title> и превью, всё остальное
 * (скрипты, стили, метка версии, Telegram) — как в index.html. Это тот же SPA: App сам решает по адресу.
 */
export function sharePageHtml(indexHtml: string, page: SharePage): string {
  if (!/<title>[^<]*<\/title>/.test(indexHtml)) throw new Error('tish-share-pages: в index.html нет <title>')
  return indexHtml
    .replace(SHARE_META, '')
    .replace(/<title>[^<]*<\/title>/, () => `<title>${escapeHtml(page.title)}</title>\n    ${shareTags(page)}`)
    // canonical index.html — «/»: у копии свой адрес, иначе поисковик счёл бы её дублем главной
    .replace(/<link rel="canonical" href="[^"]*" \/>/, () => `<link rel="canonical" href="${escapeHtml(page.url)}" />`)
    // Языки главной (hreflang) — только у главной и её языковых копий: /start, /login, /app — не её переводы
    .replace(HREFLANG, '')
}

/** Ссылки на языковые версии главной в index.html (hreflang). */
const HREFLANG = /[ \t]*<link rel="alternate" hreflang="[^"]*" href="[^"]*" \/>[ \t]*\n?/g

/** Главная на другом языке: /ky и /en — свой title, описание, превью и язык страницы; hreflang — общие, как у «/». */
export interface LangPage {
  lang: 'ky' | 'en'
  title: string
  ogTitle: string
  description: string
  ogDescription: string
  locale: string
}

export const LANG_PAGES: LangPage[] = [
  {
    lang: 'ky',
    title: 'Tish (Тиш) — Бишкекте тиш дарыгерине онлайн жазылуу',
    ogTitle: 'Tish — тиш дарыгерине онлайн жазылуу',
    description: 'Tish (Тиш) — тиш дарыгерине онлайн жазылуу: Бишкектеги жана Кыргызстандын башка шаарларындагы стоматологияны жана дарыгерди тандап, бош убакытты көрүп, бир мүнөттө жазылыңыз — чалбай эле.',
    ogDescription: 'Клиникалар жана тиш дарыгерлери: бош убакытты тандап, бир мүнөттө жазылыңыз — сайтта же Telegramда.',
    locale: 'ky_KG',
  },
  {
    lang: 'en',
    title: 'Tish — book a dentist online in Bishkek',
    ogTitle: 'Tish — book a dentist online',
    description: 'Tish — online booking with dentists in Bishkek and other cities of Kyrgyzstan: choose a dental clinic and a doctor, see free times and book in a minute, no phone calls.',
    ogDescription: 'Dental clinics and dentists: pick a free time and book in a minute — on the website or in Telegram.',
    locale: 'en_US',
  },
]

/** Готовый index.html → главная на языке page.lang (dist/ky.html, en.html). Адрес — tish.kg/<lang>. */
export function langPageHtml(indexHtml: string, page: LangPage): string {
  const url = `https://tish.kg/${page.lang}`
  const swap = (html: string, re: RegExp, value: string, what: string) => {
    if (!re.test(html)) throw new Error(`tish-lang-pages: в index.html нет ${what}`)
    return html.replace(re, (_m, head: string) => `${head}${escapeHtml(value)}"`)
  }
  let html = indexHtml
    .replace(/<html lang="ru">/, `<html lang="${page.lang}">`)
    .replace(/<title>[^<]*<\/title>/, () => `<title>${escapeHtml(page.title)}</title>`)
  html = swap(html, /(<meta name="description" content=")[^"]*"/, page.description, 'description')
  html = swap(html, /(<link rel="canonical" href=")[^"]*"/, url, 'canonical')
  html = swap(html, /(<meta property="og:title" content=")[^"]*"/, page.ogTitle, 'og:title')
  html = swap(html, /(<meta property="og:description" content=")[^"]*"/, page.ogDescription, 'og:description')
  html = swap(html, /(<meta property="og:url" content=")[^"]*"/, url, 'og:url')
  html = swap(html, /(<meta property="og:locale" content=")[^"]*"/, page.locale, 'og:locale')
  return html
}

/**
 * Копии index.html для адресов, которыми делятся (SHARE_PAGES) → dist/start.html, login.html, app.html;
 * nginx отдаёт их на /start, /login, /app. Берём index.html уже с версией (плагин tish-version раньше
 * в списке), поэтому версия, ассеты и бандл — те же самые.
 */
function sharePages(): Plugin {
  return {
    name: 'tish-share-pages',
    apply: 'build',
    enforce: 'post',
    generateBundle(_options, bundle) {
      const index = bundle['index.html']
      if (index?.type !== 'asset' || typeof index.source !== 'string') this.error('tish-share-pages: нет index.html')
      const html = index.source as string
      for (const page of SHARE_PAGES) this.emitFile({ type: 'asset', fileName: `${page.file}.html`, source: sharePageHtml(html, page) })
      for (const page of LANG_PAGES) this.emitFile({ type: 'asset', fileName: `${page.lang}.html`, source: langPageHtml(html, page) })
    },
  }
}

/**
 * Запасной цвет для старых браузеров: color-mix() — с Chrome 111, а на Windows 7/8.1 последний Chrome —
 * 109 (у клиник такие компьютеры есть). Без запаса браузер выбрасывает правило целиком: пропадают
 * цветные фоны строк дня, подсветка выбранного врача, фон предупреждений. Перед каждым правилом с
 * color-mix(in srgb, A N%, B) ставим то же правило с A (или transparent, если смешивали с прозрачным:
 * полупрозрачный слой лучше не показать, чем закрыть им расписание). Новый браузер берёт второе
 * правило — с color-mix, старый — первое.
 */
const MIX = /color-mix\(in srgb,\s*([^,()]+(?:\([^()]*\))?)\s+\d+%,\s*([^,()]+(?:\([^()]*\))?)\s*\)/g
export function colorMixFallback(value: string): string | null {
  if (!value.includes('color-mix(')) return null
  const plain = value.replace(MIX, (_m, a: string, b: string) => (b.trim() === 'transparent' ? 'transparent' : a.trim()))
  return plain.includes('color-mix(') ? null : plain
}
const colorMixPostcss = {
  postcssPlugin: 'tish-color-mix-fallback',
  Declaration(decl: Declaration) {
    if (decl.prop.startsWith('--')) return
    const fallback = colorMixFallback(decl.value)
    if (fallback != null) decl.cloneBefore({ value: fallback })
  },
}

/**
 * Запас для единиц экрана dvh/svh/lvh (Chrome 108+): у клиник есть компьютеры с Chrome 90 (2026-12-18).
 * Без запаса `height: 100dvh` старый браузер выбрасывает — панели и окна схлопывались. Перед правилом ставим
 * то же с vh; новый браузер берёт второе (dvh), старый — первое.
 */
export function viewportFallback(value: string): string | null {
  return /\d(?:d|s|l)v(?:h|w|min|max)\b/.test(value) ? value.replace(/(\d)(?:d|s|l)v(h|w|min|max)\b/g, '$1v$2') : null
}
const viewportPostcss = {
  postcssPlugin: 'tish-viewport-fallback',
  Declaration(decl: Declaration) {
    if (decl.prop.startsWith('--')) return
    const fallback = viewportFallback(decl.value)
    const prev = decl.prev()
    if (fallback != null && !(prev?.type === 'decl' && prev.prop === decl.prop)) decl.cloneBefore({ value: fallback })
  },
}

/**
 * Старые браузеры (Chrome 87+; у клиник — Windows 7/8.1 и старые ноутбуки, 2026-12-18): сборка переводит новый синтаксис
 * JS и CSS под них (`static {}` в three.js — с Chrome 94: без перевода 3D-атлас в Chrome 90 не грузился вовсе).
 */
const BROWSERS = ['chrome87', 'edge88', 'firefox78', 'safari14']

/**
 * Короткие адреса страниц сайта → их HTML — как nginx на проде (deploy/nginx/default.conf.template бэкенда): /clinics,
 * /c/<код>, /c/<код>/u/<раздел>, /c/<код>/d/<id>, /c/<код>/embed, /prices[/<услуга>[/<город>]], /articles[/<статья>], /join, /go, /ig, /guide, /tour, /crm, /compare, /learn…, /plan, /x, /s, /doc, /o, /l, /t, /z, /privacy, /terms, /account-delete, /r/<секрет>, /pay/<токен>, /about, /labs, /lab/<код>, /call.html. Без этого в
 * `npm run dev` /clinics открывал index.html (Mini App) — а страница клиники при 404 уводит на /clinics, и
 * Mini App без входа бесконечно просил /api/patient/me. null — не страница сайта (CRM, Mini App, файлы).
 */
export function sitePageFor(path: string): string | null {
  const exact: Record<string, string> = {
    '/clinics': 'clinics', '/clinic': 'clinic', '/join': 'join', '/go': 'go', '/ig': 'ig', '/guide': 'guide', '/tour': 'tour',
    '/call.html': 'call', '/learn': 'learn', '/plan': 'plan', '/about': 'about', '/labs': 'labs', '/crm': 'crm', '/compare': 'compare', '/x': 'x', '/s': 's', '/doc': 'doc', '/o': 'o', '/l': 'l', '/t': 't', '/z': 'z',
    '/privacy': 'privacy', '/terms': 'terms', '/account-delete': 'account-delete',
  }
  const clean = path.length > 1 ? path.replace(/\/$/, '') : path
  if (exact[clean]) return `/site/${exact[clean]}.html`
  if (/^\/c\/[A-Za-z0-9_-]+(\/u\/[a-z-]+)?$/.test(clean)) return '/site/clinic.html'
  if (/^\/c\/[A-Za-z0-9_-]+\/d\/\d+$/.test(clean)) return '/site/doctor.html'
  if (/^\/c\/[A-Za-z0-9_-]+\/embed$/.test(clean)) return '/site/embed.html'
  if (/^\/prices(\/[a-z0-9-]+){0,2}$/.test(clean)) return '/site/prices.html'
  if (/^\/articles(\/[a-z0-9-]+)?$/.test(clean)) return '/site/articles.html'
  if (/^\/learn\/[^/]+$/.test(clean)) return '/site/learn.html'
  if (/^\/lab\/[a-z0-9-]+$/.test(clean)) return '/site/lab.html'
  if (/^\/r\/[^/]+$/.test(clean)) return '/site/review.html'
  if (/^\/pay\/[^/]+$/.test(clean)) return '/site/pay.html'
  return null
}

/** Только `npm run dev`: страницы сайта по коротким адресам ({@link sitePageFor}); в сборке адреса раскладывает nginx. */
function sitePages(): Plugin {
  return {
    name: 'tish-site-pages-dev',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use((req, _res, next) => {
        const [path, query] = (req.url ?? '/').split('?', 2) as [string, string | undefined]
        const page = req.method === 'GET' ? sitePageFor(path) : null
        if (page) req.url = query == null ? page : `${page}?${query}`
        next()
      })
    },
  }
}

export default defineConfig({
  // Весь фронт — с корня домена (ADR 0002 бэкенда, этап 5): CRM и Mini App — index.html, страницы
  // сайта — site/*.html; nginx раскладывает адреса (deploy/nginx/default.conf.template бэкенда)
  base: '/',
  plugins: [react(), serviceWorker(), wakeWorker(), versionFile(), sharePages(), sitePages()],
  // :has() — с Chrome 105: правило копируется в вариант с атрибутом, его ставит полифил (src/lib/legacy.ts) только в старом
  // браузере. Без этого в Chrome 90 разваливались сетка расписания, меню и формы (около 400 правил)
  css: { postcss: { plugins: [colorMixPostcss, viewportPostcss, cssHasPseudo()] } },
  build: {
    target: BROWSERS,
    // Самый большой чанк — three.js 3D-атласа (engine, около 615 КБ, 160 КБ gzip): грузится только
    // при открытии атласа и дробить его незачем. Порог выше него, чтобы предупреждение ловило новые
    // разросшиеся чанки, а не этот
    chunkSizeWarningLimit: 650,
    rollupOptions: {
      // CRM и Mini App — index.html; страницы сайта — свои HTML с og:-тегами и лёгкими скриптами
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        ...Object.fromEntries(['clinic', 'lab', 'clinics', 'doctor', 'prices', 'articles', 'join', 'go', 'ig', 'call', 'guide', 'plan', 'review', 'pay', 'learn', 'about', 'labs', 'tour', 'crm', 'compare', 'x', 's', 'doc', 'o', 'l', 't', 'z', 'privacy', 'terms', 'account-delete', 'embed'].map((name) => [name, resolve(import.meta.dirname, `site/${name}.html`)])),
      },
    },
  },
  server: {
    // Тот же origin, что на проде: браузер ходит на localhost:5173, Vite передаёт /api, /web и
    // /doctors (фото врачей) в Spring Boot — без CORS, cookie-сессия сайта (dental_session) работает как за nginx
    proxy: {
      '/api': backend,
      '/web': backend,
      '/doctors': backend,
      // Вход без Telegram на ноутбуке: подпись у бэкенда в профиле local (lib/telegram.ts → startDevLogin)
      '/dev/init-data': backend,
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    unstubGlobals: true,
    // Больше asyncUtilTimeout (5 с) из setup.ts: тест с несколькими ожиданиями успевает дождаться
    testTimeout: 20_000,
  },
})
