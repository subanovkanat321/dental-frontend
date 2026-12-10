import { useEffect, useState } from 'react'

/**
 * Картинка листа и PDF с сервера — общее для «📷 Отправить листом» (SheetSend) и «📤 Отправить план пациенту» (PlanSendSheet).
 * Обе вещи готовим заранее, до нажатия: «Поделиться» и запись в буфер обмена браузер разрешает только сразу по нажатию —
 * после ожидания (рисование, загрузка) iPhone окно уже не откроет.
 */

/** Готовый файл: сам файл и ссылка blob: для просмотра и «Скачать». */
export type Ready = { file: File; url: string }

/** PDF листа с сервера: файл (для «Поделиться» и «Скачать») и отправка в бот файлом. */
export type SheetPdf = {
  /** имя файла без имени пациента: «plan-lecheniya.pdf» */
  fileName: string
  /** загрузить PDF — грузим сразу при открытии окна: «Поделиться» браузер разрешает только сразу по нажатию */
  load: () => Promise<Blob>
  /** сервер сам отправит PDF в бот пациенту; нет — только «Поделиться» и «Скачать» */
  send?: () => Promise<unknown>
}

/** Сколько ждём картинку: дольше — что-то зависло (Safari), показываем ошибку и запасные пути. */
export const DRAW_MS = 15_000

/** Можно ли поделиться файлом через системное окно «Поделиться» (телефон: WhatsApp, Telegram…). */
export function canShareFile(file: File): boolean {
  try {
    return typeof navigator.share === 'function' && typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })
  } catch {
    return false
  }
}

/** Браузер умеет положить картинку в буфер обмена (Safari, Chrome; в Telegram Mini App — не всегда). */
export function canCopyImage(): boolean {
  return typeof ClipboardItem !== 'undefined' && typeof navigator.clipboard?.write === 'function'
}

/** Сохранить файл в «Загрузки» по ссылке blob:. */
export function save(url: string, fileName: string) {
  const a = document.createElement('a')
  a.href = url
  a.download = fileName
  document.body.appendChild(a)
  a.click()
  a.remove()
}

/** Дождаться, пока браузер покажет окно: кадр отрисовки и задача после него (нет кадров — просто задача). */
function afterPaint(): Promise<void> {
  return new Promise((resolve) => {
    const next = () => setTimeout(resolve, 0)
    if (typeof window.requestAnimationFrame === 'function') window.requestAnimationFrame(next)
    else next()
  })
}

type Keyed<T> = { key: string; value: T }

/**
 * Лист печати картинкой PNG (sheetImage.ts грузится только сейчас). Рисуем после того, как окно показалось: рисование
 * надолго занимает браузер, и на iPhone окно со «Готовим…» появлялось только в конце. Зависло (Safari) — через DRAW_MS
 * `failed`. `key` — что на листе (вид, цены, примечание): поменялся — рисуем заново; `null` — не рисуем.
 */
export function useSheetPng(sheet: () => HTMLElement | null, fileName: string, key: string | null): { ready: Ready | null; failed: boolean } {
  const [state, setState] = useState<Keyed<Ready | 'failed'> | null>(null)
  useEffect(() => {
    if (key == null) return
    let alive = true
    let url = ''
    let timer: ReturnType<typeof setTimeout> | undefined
    const draw = () => Promise.race([
      import('./sheetImage').then(({ sheetPng }) => {
        const el = sheet()
        if (!el) throw new Error('Нет листа')
        return sheetPng(el)
      }),
      new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('Долго рисуется')), DRAW_MS) }),
    ])
    afterPaint()
      .then(() => {
        if (!alive) throw new Error('Закрыли')
        return draw()
      })
      .then((blob) => {
        if (!alive) return
        url = URL.createObjectURL(blob)
        setState({ key, value: { file: new File([blob], fileName, { type: 'image/png' }), url } })
      })
      .catch(() => alive && setState({ key, value: 'failed' }))
      .finally(() => clearTimeout(timer))
    return () => {
      alive = false
      clearTimeout(timer)
      if (url) URL.revokeObjectURL(url)
    }
    // Рисуем по ключу: лист меняется только вместе с ним
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  const value = key != null && state?.key === key ? state.value : null
  return { ready: value && value !== 'failed' ? value : null, failed: value === 'failed' }
}

/**
 * PDF листа с сервера — грузим заранее, чтобы «Поделиться PDF» сработало прямо по нажатию. `key` — какой PDF (вид, цены,
 * примечание): поменялся — грузим заново; `null` — не грузим.
 */
export function usePdf(source: SheetPdf | undefined, key: string | null = 'once'): { ready: Ready | null; error: string } {
  const [state, setState] = useState<Keyed<Ready | { error: string }> | null>(null)
  useEffect(() => {
    if (!source || key == null) return
    let alive = true
    let url = ''
    source.load()
      .then((blob) => {
        if (!alive) return
        url = URL.createObjectURL(blob)
        setState({ key, value: { file: new File([blob], source.fileName, { type: 'application/pdf' }), url } })
      })
      .catch((e: unknown) => alive && setState({ key, value: { error: e instanceof Error ? e.message : 'ошибка сервера' } }))
    return () => {
      alive = false
      if (url) URL.revokeObjectURL(url)
    }
    // По ключу: source — новый объект на каждый рендер
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, Boolean(source)])
  const value = source && key != null && state?.key === key ? state.value : null
  return { ready: value && 'file' in value ? value : null, error: value && 'error' in value ? value.error : '' }
}
