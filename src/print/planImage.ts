import { api, fetchBlob, unwrap, upload, type Schemas } from '../api/client'
import type { SheetImage } from './SheetSend'

/** Как напечатать PDF плана — те же переключатели, что над листом (вид, «С ценами», примечание). */
export type PlanPdfOptions = Schemas['PlanMessageControllerPlanPdfRequest']

/**
 * «📷 Отправить листом» у плана лечения: картинка — в бот пациенту (POST …/plan/send-image, multipart, сервер шлёт фото и
 * не хранит его), иначе «Поделиться» или «Скачать». Имя файла — без имени пациента.
 *
 * «📄 PDF» — тот же лист, собранный сервером (POST …/plan/pdf): не зависит от того, нарисует ли браузер картинку (iPhone).
 * Цены и итоги считает сервер; ассистенту он цены не положит. Примечание — в теле запроса, не в адресе.
 */
export function planImage(patientId: number, options: PlanPdfOptions = {}): SheetImage {
  return {
    fileName: 'plan-lecheniya.png',
    send: (png) => {
      const body = new FormData()
      body.append('image', png, 'plan.png')
      return upload(`/api/patients/${patientId}/plan/send-image`, body)
    },
    pdf: {
      fileName: 'plan-lecheniya.pdf',
      load: () => fetchBlob(`/api/patients/${patientId}/plan/pdf`, options),
      send: () => unwrap(api.POST('/api/patients/{patientId}/plan/pdf/send', { params: { path: { patientId } }, body: options })),
    },
  }
}
