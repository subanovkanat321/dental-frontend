import type { Schemas } from '../api/client'

type FileView = Schemas['PatientFilesView']

/** PDF в «Снимках и фото» (V353 бэкенда): скан, заключение КТ. Сервер проверяет сам — по первым байтам «%PDF-». */
export const PDF_TYPE = 'application/pdf'

/** Больше сервер не примет (PatientFiles.MAX_PDF). */
export const MAX_PDF_BYTES = 10 * 1024 * 1024

export const isPdfFile = (f: File) => f.type === PDF_TYPE || /\.pdf$/i.test(f.name)

/** Файл из списка — PDF: миниатюры нет (значок), в «до / после» не берём; «Отправить пациенту» — файлом и карточкой «Открыть PDF». */
export const isPdfView = (f: Pick<FileView, 'contentType'>) => f.contentType === PDF_TYPE
