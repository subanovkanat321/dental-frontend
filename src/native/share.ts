import { Capacitor } from '@capacitor/core'
import { Directory, Filesystem } from '@capacitor/filesystem'
import { Share } from '@capacitor/share'

/**
 * «Поделиться» и «Скачать» в приложении из магазина. Страницы Tish зовут обычный navigator.share({ files }) и ссылку
 * a[download] с blob: — в браузере это работает, а в WebView Android — нет (там нет ни Web Share, ни скачивания blob:),
 * на iPhone — не для всех файлов. Поэтому в приложении подменяем эти два места на системное окно «Поделиться»
 * (@capacitor/share): WhatsApp, Telegram, «Сохранить в Файлы», печать. Страницам менять ничего не нужно: PDF плана,
 * талон, отчёт о зубах, снимки, документы получают рабочую кнопку сами.
 *
 * Файлы на время отправки лежат в кэше телефона (папка shared) и убираются при следующем запуске — после отправки
 * сразу нельзя: приложение-получатель может ещё читать файл. В кэше нет ни логов, ни имён пациентов в названиях:
 * имя файла приходит от страницы (plan.pdf, tish-talon-7.pdf), мы оставляем только латиницу и цифры.
 * Плагинов нет в установленной сборке (старая версия приложения) — не трогаем ничего: работает, как работало.
 */
const DIR = 'shared'

/** Сколько файлов за раз: больше системное окно не берёт, и это не страница «Документы пациенту» на 30 листов. */
const MAX_FILES = 10

function available(): boolean {
  try {
    return Capacitor.isPluginAvailable('Share') && Capacitor.isPluginAvailable('Filesystem')
  } catch {
    return false
  }
}

/** Имя файла без кириллицы и спецсимволов: оно идёт в путь и в адрес file://. */
export function safeName(name: string, index: number): string {
  const dot = name.lastIndexOf('.')
  const ext = dot > 0 ? name.slice(dot + 1).replace(/[^A-Za-z0-9]+/g, '').slice(0, 8) : ''
  const base = (dot > 0 ? name.slice(0, dot) : name).replace(/[^A-Za-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '')
  return `${Date.now()}-${index}-${base || 'file'}${ext ? `.${ext}` : ''}`
}

async function toBase64(file: Blob): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer())
  let binary = ''
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) binary += String.fromCharCode(...bytes.subarray(i, i + chunk))
  return btoa(binary)
}

async function cacheFile(file: File, index: number): Promise<string> {
  const written = await Filesystem.writeFile({
    path: `${DIR}/${safeName(file.name, index)}`,
    data: await toBase64(file),
    directory: Directory.Cache,
    recursive: true,
  })
  return written.uri
}

/** Прошлые отправленные файлы — удалить (при запуске). Нет папки — не страшно. */
async function cleanCache(): Promise<void> {
  try {
    await Filesystem.rmdir({ path: DIR, directory: Directory.Cache, recursive: true })
  } catch {
    // папки ещё нет
  }
}

function canShareData(data?: ShareData): boolean {
  if (!data) return false
  const files = data.files ?? []
  if (files.length > MAX_FILES) return false
  return files.length > 0 || Boolean(data.url || data.text)
}

async function nativeShare(data: ShareData): Promise<void> {
  const files = data.files ?? []
  if (!canShareData(data)) throw new TypeError('нечего отправлять')
  const uris: string[] = []
  for (const [i, file] of files.entries()) uris.push(await cacheFile(file, i))
  try {
    await Share.share({
      title: data.title,
      text: data.text,
      url: data.url,
      files: uris.length > 0 ? uris : undefined,
      dialogTitle: data.title,
    })
  } catch (e) {
    // Закрыли окно, никуда не отправив — как отмена в браузере: страницы такой отказ молча глотают
    if (e instanceof Error && /cancel/i.test(e.message)) throw new DOMException('Share canceled', 'AbortError')
    throw e
  }
}

/** Ссылка «скачать» с blob: (lib/download.ts, print/sheetFiles.ts) — отдаём файл системному окну «Поделиться». */
async function shareBlobLink(href: string, name: string): Promise<void> {
  const blob = await (await fetch(href)).blob()
  const file = new File([blob], name, { type: blob.type || 'application/octet-stream' })
  try {
    await nativeShare({ files: [file], title: name })
  } catch (e) {
    if (!(e instanceof DOMException && e.name === 'AbortError')) throw e
  }
}

function onClick(event: MouseEvent): void {
  const link = (event.target as Element | null)?.closest?.('a[download]')
  const href = link?.getAttribute('href') ?? ''
  if (!link || !href.startsWith('blob:')) return
  event.preventDefault()
  event.stopPropagation()
  void shareBlobLink(href, link.getAttribute('download') || 'file').catch(() => {
    // не вышло — страница не узнает; пользователь нажмёт ещё раз
  })
}

/** Из nativeStart: подменить navigator.share / canShare и скачивание blob:. */
export function installNativeShare(): void {
  if (!available()) return
  void cleanCache()
  Object.defineProperty(navigator, 'canShare', { configurable: true, value: canShareData })
  Object.defineProperty(navigator, 'share', { configurable: true, value: nativeShare })
  document.addEventListener('click', onClick, true)
}
