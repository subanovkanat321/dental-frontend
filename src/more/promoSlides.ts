import type { Schemas } from '../api/client'
import type { StorySet } from '../stories/types'
import type { Tip } from '../tips/catalog'

type News = Schemas['TishNewsControllerItem']

/** Вид слайда карусели: свой градиент и подпись («Новость», «Совет», «Как сделать»). */
export type PromoKind = 'news' | 'tip' | 'story'

/**
 * Слайд карусели «Новости и советы» (2026-12-12): подпись вида, заголовок (до двух строк), одна строка-акцент и картинка
 * справа (эмодзи). Нажатие на весь слайд — `open`. Только тексты Tish — данных пациентов в слайдах нет.
 */
export type PromoSlide = {
  /** Неизменный ключ: `news:<id>`, `tip:<id>`, `story:<id>` */
  key: string
  kind: PromoKind
  label: string
  title: string
  accent?: string
  art: string
  /** Новость ещё не открывали (на этом устройстве) — точка «новое» у подписи */
  fresh?: boolean
  /** Что откроется — для читалок экрана («Открыть новость», «Показать»…) */
  cta: string
}

export const KIND_LABEL: Record<PromoKind, string> = { news: 'Новость', tip: 'Совет', story: 'Как сделать' }

const LEAD_EMOJI = /^\s*((?:\p{Extended_Pictographic}|\p{Regional_Indicator})(?:️|‍(?:\p{Extended_Pictographic})|\p{Emoji_Modifier})*)\s*/u

/** «🧾 Чек после оплаты» → эмодзи «🧾» (на картинку справа) и текст без него. Нет эмодзи — запасной. */
export function splitEmoji(text: string, fallback: string): { art: string; text: string } {
  const m = LEAD_EMOJI.exec(text)
  if (!m || m[0].length >= text.length) return { art: fallback, text: text.trim() }
  return { art: m[1]!, text: text.slice(m[0].length).trim() }
}

/** Первая строка или первое предложение — строка-акцент под заголовком (длинное обрежет CSS многоточием). */
export function firstLine(text: string | undefined): string | undefined {
  const line = text?.split('\n').map((l) => l.trim()).find(Boolean)
  if (!line) return undefined
  const dot = line.search(/[.!?](\s|$)/)
  return dot > 0 && dot < line.length - 1 ? line.slice(0, dot + 1) : line
}

function newsSlide(n: News, fresh: boolean): PromoSlide {
  const { art, text } = splitEmoji(n.title ?? '', '📢')
  return { key: `news:${n.id ?? n.title}`, kind: 'news', label: KIND_LABEL.news, title: text, accent: firstLine(n.text), art, fresh, cta: 'Открыть новость' }
}

function tipSlide(t: Tip): PromoSlide {
  const { art, text } = splitEmoji(t.title, '💡')
  const cta = 'show' in t.action ? 'Показать' : 'link' in t.action ? 'Открыть' : 'Подробнее'
  return { key: `tip:${t.id}`, kind: 'tip', label: KIND_LABEL.tip, title: text, accent: firstLine(t.text), art, cta }
}

function storySlide(s: StorySet): PromoSlide {
  const first = s.slides[0]
  const steps = s.slides.length
  return { key: `story:${s.id}`, kind: 'story', label: KIND_LABEL.story, title: s.title,
    accent: steps > 1 ? `${first?.title} · ещё ${steps - 1} ${steps - 1 === 1 ? 'шаг' : steps - 1 < 5 ? 'шага' : 'шагов'}` : first?.title,
    art: typeof s.icon === 'string' ? s.icon : '📖', cta: 'Смотреть' }
}

/** Детерминированный генератор по зерну (mulberry32): один и тот же порядок на всё время показа карусели. */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Перемешивание Фишера — Йетса (копия, исходный массив не трогаем). */
function shuffled<T>(list: T[], random: () => number): T[] {
  const out = [...list]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[out[i], out[j]] = [out[j]!, out[i]!]
  }
  return out
}

/**
 * Порядок карусели: сначала новости, которые ещё не открывали (свежие — первыми, как пришли с сервера), потом советы и
 * истории «как сделать», в конце — уже прочитанные новости (их тоже можно перечитать).
 * С `random` (2026-12-17, владелец: «читают первые и уходят — до последних никогда не доберутся») советы с историями и
 * прочитанные новости перемешаны: каждый заход — другие первые слайды. Непрочитанные новости всё равно первые.
 * Без `random` — постоянный порядок (советы как в каталоге: сначала то, чем клиника ещё не пользуется).
 */
export function promoSlides({ news, isRead, tips, stories, random }: {
  news: News[]
  isRead: (n: News) => boolean
  tips: Tip[]
  stories: StorySet[]
  random?: () => number
}): PromoSlide[] {
  const withTitle = news.filter((n) => n.title)
  const unread = withTitle.filter((n) => !isRead(n)).map((n) => newsSlide(n, true))
  const middle = [...tips.map(tipSlide), ...stories.filter((s) => s.slides.length > 0).map(storySlide)]
  const read = withTitle.filter((n) => isRead(n)).map((n) => newsSlide(n, false))
  return random ? [...unread, ...shuffled(middle, random), ...shuffled(read, random)] : [...unread, ...middle, ...read]
}
