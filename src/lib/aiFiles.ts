import { resizePhoto } from '../medical/thumb'

/**
 * Фото и PDF документа для разбора ИИ на сервере — общее у «Прайса из фото или PDF» и «Прихода по фото накладной»
 * (как AiDocuments на сервере): до 5 файлов, файл до 10 МБ, фото ужимаем до 1600 px, PDF уходит как есть.
 */
export const AI_MAX_FILES = 5
const MAX_BYTES = 10 * 1024 * 1024

/** Что не так с выбранными файлами (пусто — можно отправлять); сервер проверяет то же и ещё страницы. */
export function aiFilesError(files: File[]): string {
  if (files.length > AI_MAX_FILES) return `Не больше ${AI_MAX_FILES} файлов за раз`
  if (files.some((f) => f.size > MAX_BYTES)) return 'Файл больше 10 МБ — сфотографируйте заново или разделите PDF'
  if (files.some((f) => f.type !== 'application/pdf' && !f.type.startsWith('image/'))) return 'Можно фото или PDF'
  return ''
}

/** Форма «files»: фото — уменьшенной копией JPEG, PDF — как есть. */
export async function aiFilesForm(files: File[], photoName: string): Promise<FormData> {
  const form = new FormData()
  for (const f of files) {
    if (f.type === 'application/pdf') form.append('files', f, f.name)
    else form.append('files', await resizePhoto(f, 1600, 0.9), photoName)
  }
  return form
}
