import { upload, type Schemas } from '../api/client'
import { resizePhoto } from './thumb'

type FileView = Schemas['PatientFilesView']

/**
 * Один снимок в «Снимки и фото» пациента: ужатый до 2560 px и миниатюра 400 px (сервер отдаёт её по ?thumb=true).
 * Одно место для «Снимков и фото» в медкарте и «До и после → Разложить фото».
 */
export async function uploadPatientPhoto(patientId: number, file: Blob, { kind, caption, takenOn }: {
  kind: NonNullable<FileView['kind']>
  caption?: string
  /** «2026-12-07»; нет — сервер возьмёт день загрузки */
  takenOn?: string
}): Promise<FileView> {
  const form = new FormData()
  form.append('file', await resizePhoto(file, 2560, 0.9), 'image.jpg')
  form.append('thumb', await resizePhoto(file, 400, 0.8), 'thumb.jpg')
  form.append('kind', kind)
  if (caption) form.append('caption', caption)
  if (takenOn) form.append('takenOn', takenOn)
  return upload<FileView>(`/api/patients/${patientId}/files`, form)
}

/**
 * PDF (скан, заключение КТ) — как есть, без уменьшения и без миниатюры: в списке у него значок. Вид «Фото зубов» для PDF не
 * бывает — тогда «Документ» (фото зубов идут в «до / после»).
 */
export async function uploadPatientPdf(patientId: number, file: File, { kind, caption, takenOn }: {
  kind: NonNullable<FileView['kind']>
  caption?: string
  takenOn?: string
}): Promise<FileView> {
  const form = new FormData()
  form.append('file', file, 'document.pdf')
  form.append('kind', kind === 'PHOTO' ? 'OTHER' : kind)
  if (caption) form.append('caption', caption)
  if (takenOn) form.append('takenOn', takenOn)
  return upload<FileView>(`/api/patients/${patientId}/files`, form)
}
