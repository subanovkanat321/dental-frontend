import { timeOf } from '../lib/time'
import { whenAt, type WebLang } from './i18n'

/** «В четверг, 31 декабря, в 09:00 – 09:30»: всегда дата, а не «завтра» — картинку сохраняют и смотрят в другой день. */
export function ticketWhen(lang: WebLang, startAt: string, endAt?: string | null): string {
  const end = endAt && endAt !== startAt ? ` – ${timeOf(endAt)}` : ''
  return `${whenAt(lang, startAt, new Date(0))}${end}`
}

/** Картинка файлом; в приложении Tish вместо скачивания откроется «Поделиться» (native/share.ts). */
export function downloadTicket(png: Blob, name: string) {
  const url = URL.createObjectURL(png)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
