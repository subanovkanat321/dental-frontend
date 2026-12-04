/**
 * Связь страницы записи во фрейме (/c/<код>/embed) с виджетом на сайте клиники (public/widget.js) через postMessage.
 *
 * Рукопожатие: виджет, когда фрейм загрузился, шлёт сюда `{ source: 'tish-widget', type: 'init' }` строго на домен Tish.
 * Мы принимаем его только от своего родительского окна (event.source === window.parent) и с адреса http(s) — так узнаём
 * сайт клиники (event.origin) и дальше пишем только ему (targetOrigin — этот адрес, не «*»). Чужая вкладка или соседний
 * фрейм не станут адресатом, а первый адрес не перезаписать вторым «init». В сообщениях — только высота окна, «готово»,
 * «закрыть» и «записались», без имени и телефона пациента.
 *
 * Фрейм может загрузиться раньше, чем React запустит мост, — тогда первый «init» виджета (на событие load) пропал бы.
 * Поэтому мост сам говорит родителю «hello» (без данных, на любой адрес — адреса ещё не знаем), и виджет на него
 * отвечает «init» тем же строгим способом.
 */
export type EmbedMessage = { type: 'ready' } | { type: 'resize'; height: number } | { type: 'close' } | { type: 'booked' }

/** «init» от виджета: из родительского окна, от виджета Tish, с адреса сайта (не file:, не «null» песочницы). */
export function isWidgetInit(event: Pick<MessageEvent, 'data' | 'origin' | 'source'>, parent: Window | null): boolean {
  const data = event.data as { source?: unknown; type?: unknown } | null
  return Boolean(parent) && event.source === parent && typeof data === 'object' && data !== null
    && data.source === 'tish-widget' && data.type === 'init' && /^https?:\/\/[^/]+$/.test(event.origin)
}

export type EmbedBridge = { post: (message: EmbedMessage) => void; stop: () => void }

/**
 * Слушать «init» и отвечать сайту клиники. Страница открыта не во фрейме (новая вкладка) — ничего не делает.
 * Высоту содержимого шлёт сама (ResizeObserver): виджет подгоняет по ней окно на компьютере.
 */
export function startEmbedBridge(win: Window = window): EmbedBridge {
  const parent = win.parent && win.parent !== win ? win.parent : null
  let target: string | null = null
  const send = (message: EmbedMessage) => {
    if (parent && target) parent.postMessage({ source: 'tish-embed', ...message }, target)
  }
  const height = () => Math.ceil(win.document.documentElement.scrollHeight)
  const onMessage = (event: MessageEvent) => {
    if (target || !isWidgetInit(event, parent)) return
    target = event.origin
    send({ type: 'ready' })
    send({ type: 'resize', height: height() })
  }
  win.addEventListener('message', onMessage)
  parent?.postMessage({ source: 'tish-embed', type: 'hello' }, '*')
  let last = 0
  const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(() => {
    const h = height()
    if (h !== last) {
      last = h
      send({ type: 'resize', height: h })
    }
  }) : null
  observer?.observe(win.document.body)
  return {
    post: send,
    stop: () => {
      win.removeEventListener('message', onMessage)
      observer?.disconnect()
    },
  }
}
