/**
 * «Открой такой-то канал „Сообщества“» из другого места приложения («Помощь» → «Обучающие видео» → «Новости Tish» с
 * раскрытым закреплённым). Просьба живёт в памяти вкладки, пока её не заберёт страница «Сообщество»: адрес раздела
 * один (#/community), канал в нём не хранится.
 */
export type ChannelRequest = { slug: string; pinned: boolean }

let wanted: ChannelRequest | null = null
const listeners = new Set<() => void>()

/** Перейти в «Сообщество» и открыть канал; {@code pinned} — сразу раскрыть список закреплённого. */
export function openChannel(slug: string, pinned = false): void {
  wanted = { slug, pinned }
  if (window.location.hash.replace(/^#\/?/, '') !== 'community') window.location.hash = '/community'
  listeners.forEach((fn) => fn())
}

/** Снять просьбу: человек сам выбрал другой канал или ушёл из «Сообщества». */
export function takeChannelRequest(): ChannelRequest | null {
  const w = wanted
  wanted = null
  if (w) listeners.forEach((fn) => fn())
  return w
}

/** Текущая просьба (страница показывает этот канал, пока просьбу не сняли); объект тот же до новой просьбы. */
export function peekChannelRequest(): ChannelRequest | null {
  return wanted
}

// Ушли из «Сообщества» — просьба больше не нужна: в следующий раз раздел откроется как обычно. По адресу, а не по
// размонтированию страницы: так не зависит от того, сколько раз React смонтировал её (StrictMode в разработке)
if (typeof window !== 'undefined') {
  window.addEventListener('hashchange', () => {
    if (wanted && !/^#\/?community(\/|$)/.test(window.location.hash)) takeChannelRequest()
  })
}

/** Подписка страницы «Сообщество», если она уже открыта в момент просьбы. */
export function onChannelRequest(fn: () => void): () => void {
  listeners.add(fn)
  return () => { listeners.delete(fn) }
}
