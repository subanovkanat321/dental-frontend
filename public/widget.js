/*
 * Виджет онлайн-записи Tish для собственного сайта клиники («Настройки → Привлечение пациентов → Сайт»).
 *
 *   <script src="https://tish.kg/widget.js" data-clinic="<код>" async></script>
 *     data-text      — текст кнопки (по умолчанию «Записаться онлайн»)
 *     data-color     — цвет кнопки, #RRGGBB (по умолчанию бирюзовый Tish)
 *     data-position  — right | left — угол экрана; none — без плавающей кнопки (только ссылки ниже)
 *     data-doctor, data-service — сразу к врачу / на услугу (id из ссылок в CRM)
 *     data-lang      — ru | ky | en
 *
 *   <a href="https://tish.kg/c/<код>#book" data-tish-book>Записаться</a> — любая ссылка с data-tish-book открывает то же окно
 *   (без скрипта — просто ссылка на страницу записи). window.TishBooking.open({ doctor, service }) — открыть из своего кода.
 *
 * Окно — фрейм страницы /c/<код>/embed с домена Tish: имя и телефон пациента вводятся там и уходят прямо в Tish, сайт
 * клиники их не видит. Переписка с фреймом (postMessage) — только с доменом Tish и только с этим фреймом; фрейм отвечает
 * только тому сайту, который его открыл. Ничего не пишет в cookie и localStorage сайта. Нет связи с фреймом за 10 секунд —
 * в окне ссылка «Открыть запись в новой вкладке».
 */
(function () {
  'use strict'
  if (window.TishBooking && window.TishBooking.version) return

  var script = document.currentScript || document.querySelector('script[src*="/widget.js"][data-clinic]') || document.querySelector('script[src*="/widget.js"]')
  if (!script) return
  var ORIGIN
  try {
    ORIGIN = new URL(script.src, location.href).origin
  } catch (e) {
    return
  }
  var data = script.dataset || {}
  var CODE_RE = /^[A-Za-z0-9_-]{1,32}$/
  var ID_RE = /^[0-9]{1,18}$/
  var clinic = CODE_RE.test(data.clinic || '') ? data.clinic : null
  var lang = /^(ru|ky|en)$/.test(data.lang || '') ? data.lang : null
  var TEXTS = {
    ru: { book: 'Записаться онлайн', close: 'Закрыть', title: 'Онлайн-запись', fallback: 'Не открылось?', newTab: 'Открыть запись в новой вкладке' },
    ky: { book: 'Онлайн жазылуу', close: 'Жабуу', title: 'Онлайн жазылуу', fallback: 'Ачылган жокпу?', newTab: 'Жазылууну жаңы өтмөктө ачуу' },
    en: { book: 'Book online', close: 'Close', title: 'Online booking', fallback: 'Not loading?', newTab: 'Open booking in a new tab' },
  }
  var t = TEXTS[lang || (/^ky/i.test(document.documentElement.lang || '') ? 'ky' : /^en/i.test(document.documentElement.lang || '') ? 'en' : 'ru')]
  var color = /^#[0-9a-fA-F]{6}$/.test(data.color || '') ? data.color : '#0E8A80'
  var position = data.position === 'left' ? 'left' : data.position === 'none' ? 'none' : 'right'
  var text = (data.text || '').trim().slice(0, 40) || t.book

  /** Белый или тёмный текст на кнопке — что контрастнее: белый на жёлтом не прочитать. */
  function inkOn(hex) {
    var n = parseInt(hex.slice(1), 16)
    var c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(function (v) {
      v /= 255
      return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)
    })
    var lum = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
    return 1.05 / (lum + 0.05) >= (lum + 0.05) / 0.071 ? '#FFFFFF' : '#0F2A30'
  }

  /** Адрес страницы записи для фрейма: только код клиники, id врача и услуги, язык и цвет — данных пациента нет. */
  function embedUrl(opts) {
    var code = CODE_RE.test(opts.clinic || '') ? opts.clinic : clinic
    if (!code) return null
    var q = ['from=widget']
    if (ID_RE.test(String(opts.doctor || ''))) q.push('doctor=' + opts.doctor)
    if (ID_RE.test(String(opts.service || ''))) q.push('service=' + opts.service)
    var l = /^(ru|ky|en)$/.test(opts.lang || '') ? opts.lang : lang
    if (l) q.push('lang=' + l)
    q.push('color=' + encodeURIComponent(color.slice(1)))
    return ORIGIN + '/c/' + code + '/embed?' + q.join('&')
  }

  /** Та же запись обычной страницей — если фрейм не открылся (строгий браузер, блокировщик). */
  function pageUrl(opts) {
    var code = CODE_RE.test(opts.clinic || '') ? opts.clinic : clinic
    var q = ['from=widget']
    if (ID_RE.test(String(opts.doctor || ''))) q.push('doctor=' + opts.doctor)
    return ORIGIN + '/c/' + code + '?' + q.join('&') + '#book'
  }

  // Всё своё — в Shadow DOM: стили сайта клиники не ломают кнопку и окно, а наши — сайт
  var host = document.createElement('div')
  host.setAttribute('data-tish-widget', '')
  var root = host.attachShadow ? host.attachShadow({ mode: 'open' }) : host
  var ink = inkOn(color)
  var style = document.createElement('style')
  style.textContent = [
    ':host{all:initial}',
    '.tw-fab{position:fixed;bottom:20px;' + (position === 'left' ? 'left' : 'right') + ':20px;z-index:2147483000;display:inline-flex;align-items:center;gap:8px;',
    'min-height:48px;padding:12px 20px;border:0;border-radius:999px;background:' + color + ';color:' + ink + ';cursor:pointer;',
    'font:600 16px/1.2 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;box-shadow:0 6px 20px rgba(15,42,48,.28)}',
    '.tw-fab:hover{filter:brightness(.94)}.tw-fab:focus-visible{outline:3px solid ' + color + ';outline-offset:3px}',
    '.tw-fab svg{width:20px;height:20px;flex:none}',
    '.tw-overlay{position:fixed;inset:0;z-index:2147483001;display:flex;align-items:center;justify-content:center;background:rgba(15,42,48,.5)}',
    '.tw-dialog{position:relative;display:flex;flex-direction:column;width:min(480px,calc(100vw - 32px));height:min(720px,calc(100vh - 48px));',
    'background:#fff;border-radius:14px;overflow:hidden;box-shadow:0 20px 60px rgba(0,0,0,.3)}',
    '.tw-bar{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 6px 6px 16px;border-bottom:1px solid #DCE4E5;',
    'font:600 15px/1.3 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#0F2A30}',
    '.tw-close{width:44px;height:44px;border:0;border-radius:10px;background:transparent;color:#4C6268;font-size:26px;line-height:1;cursor:pointer}',
    '.tw-close:hover{background:#E9EFEF}.tw-close:focus-visible{outline:3px solid ' + color + ';outline-offset:-3px}',
    '.tw-frame{flex:1;width:100%;border:0;display:block;background:#fff}',
    '.tw-fallback{margin:0;padding:10px 16px;border-top:1px solid #DCE4E5;font:14px/1.4 system-ui,sans-serif;color:#4C6268}',
    '.tw-fallback a{color:#0B6E66;font-weight:600}',
    '@media (max-width:640px){.tw-dialog{width:100vw;height:100%;border-radius:0}.tw-fab{bottom:16px;' + (position === 'left' ? 'left' : 'right') + ':16px}}',
    '@media (prefers-reduced-motion:no-preference){.tw-dialog{animation:tw-in .18s ease-out}@keyframes tw-in{from{opacity:0;transform:translateY(12px)}}}',
  ].join('')
  root.appendChild(style)

  var overlay = null
  var frame = null
  var opener = null
  var readyTimer = null
  var savedOverflow = ''

  function sendInit() {
    if (frame && frame.contentWindow) frame.contentWindow.postMessage({ source: 'tish-widget', type: 'init' }, ORIGIN)
  }

  function onKey(e) {
    if (e.key === 'Escape') close()
  }

  function close() {
    if (!overlay) return
    clearTimeout(readyTimer)
    overlay.remove()
    overlay = null
    frame = null
    document.documentElement.style.overflow = savedOverflow
    document.removeEventListener('keydown', onKey, true)
    if (opener && opener.focus) opener.focus()
  }

  function open(opts) {
    opts = opts || {}
    var src = embedUrl(opts)
    if (!src) return false
    close()
    opener = document.activeElement
    overlay = document.createElement('div')
    overlay.className = 'tw-overlay'
    overlay.addEventListener('click', function (e) {
      if (e.target === overlay) close()
    })
    var dialog = document.createElement('div')
    dialog.className = 'tw-dialog'
    dialog.setAttribute('role', 'dialog')
    dialog.setAttribute('aria-modal', 'true')
    dialog.setAttribute('aria-label', t.title)
    var bar = document.createElement('div')
    bar.className = 'tw-bar'
    var title = document.createElement('span')
    title.textContent = t.title
    var x = document.createElement('button')
    x.type = 'button'
    x.className = 'tw-close'
    x.setAttribute('aria-label', t.close)
    x.textContent = '×'
    x.addEventListener('click', close)
    bar.appendChild(title)
    bar.appendChild(x)
    frame = document.createElement('iframe')
    frame.className = 'tw-frame'
    frame.title = t.title
    frame.src = src
    // Камера, геолокация и прочее фрейму не нужны; оплаты в записи нет
    frame.setAttribute('allow', '')
    frame.setAttribute('referrerpolicy', 'strict-origin')
    // Рукопожатие: фрейм узнаёт адрес нашего сайта из event.origin и дальше пишет только ему. «init» — когда фрейм
    // загрузился и ещё раз в ответ на его «hello» (страница записи могла запуститься позже события load)
    frame.addEventListener('load', sendInit)
    dialog.appendChild(bar)
    dialog.appendChild(frame)
    overlay.appendChild(dialog)
    root.appendChild(overlay)
    savedOverflow = document.documentElement.style.overflow
    document.documentElement.style.overflow = 'hidden'
    document.addEventListener('keydown', onKey, true)
    x.focus()
    readyTimer = setTimeout(function () {
      if (!overlay || dialog.querySelector('.tw-fallback')) return
      var p = document.createElement('p')
      p.className = 'tw-fallback'
      var a = document.createElement('a')
      a.href = pageUrl(opts)
      a.target = '_blank'
      a.rel = 'noopener'
      a.textContent = t.newTab
      p.appendChild(document.createTextNode(t.fallback + ' '))
      p.appendChild(a)
      dialog.appendChild(p)
    }, 10000)
    return true
  }

  /** Сообщение от нашего фрейма? Только с домена Tish и только из открытого окна — чужой фрейм или вкладка не в счёт. */
  function fromFrame(e) {
    return Boolean(frame && frame.contentWindow) && e.origin === ORIGIN && e.source === frame.contentWindow && e.data && e.data.source === 'tish-embed'
  }

  window.addEventListener('message', function (e) {
    if (!fromFrame(e)) return
    var type = e.data.type
    if (type === 'hello') {
      sendInit()
    } else if (type === 'ready') {
      clearTimeout(readyTimer)
    } else if (type === 'close') {
      close()
    } else if (type === 'resize' && typeof e.data.height === 'number' && window.innerWidth > 640) {
      // Окно по высоте записи: короткий шаг — короткое окно, длинный — до края экрана (дальше прокрутка во фрейме)
      var dialog = frame.parentNode
      var h = Math.max(360, Math.min(Math.round(e.data.height) + 57, window.innerHeight - 48))
      dialog.style.height = h + 'px'
    } else if (type === 'booked') {
      // Сайт клиники может посчитать запись (своя аналитика): событие без имени и телефона пациента
      try {
        window.dispatchEvent(new CustomEvent('tish:booked', { detail: { clinic: clinic } }))
      } catch (err) {
        // старый браузер без CustomEvent
      }
    }
  })

  /** Ссылка вида https://tish.kg/c/<код>[?doctor=…][#book] → параметры окна; чужая ссылка — null (ведём по ней как обычно). */
  function linkOptions(a) {
    try {
      var u = new URL(a.href, location.href)
      if (u.origin !== ORIGIN) return null
      var m = u.pathname.match(/^\/c\/([A-Za-z0-9_-]{1,32})(?:\/embed)?\/?$/)
      if (!m) return null
      return { clinic: m[1], doctor: u.searchParams.get('doctor') || a.getAttribute('data-doctor'), service: u.searchParams.get('service') || a.getAttribute('data-service') }
    } catch (err) {
      return null
    }
  }

  document.addEventListener('click', function (e) {
    if (!host.isConnected) return
    var target = e.target
    var a = target && target.closest ? target.closest('a[data-tish-book]') : null
    if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    var opts = linkOptions(a)
    if (opts && open(opts)) e.preventDefault()
  })

  if (clinic && position !== 'none') {
    var fab = document.createElement('button')
    fab.type = 'button'
    fab.className = 'tw-fab'
    fab.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'
      + '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18M9 15l2 2 4-4"/></svg>'
    var label = document.createElement('span')
    label.textContent = text
    fab.appendChild(label)
    fab.addEventListener('click', function () {
      open({ doctor: data.doctor, service: data.service })
    })
    root.appendChild(fab)
  }

  function mount() {
    if (!host.isConnected) document.body.appendChild(host)
  }
  if (document.body) mount()
  else document.addEventListener('DOMContentLoaded', mount)

  window.TishBooking = { version: 1, open: open, close: close }
})()
