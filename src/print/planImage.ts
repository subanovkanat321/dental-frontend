import { api, fetchBlob, unwrap, upload, type Schemas } from '../api/client'
import { priorityGrouped } from '../lib/planPriority'
import type { SheetImage } from './SheetSend'

/** Как напечатать PDF плана — те же переключатели, что над листом (вид, «С ценами», примечание). */
export type PlanPdfOptions = Schemas['PlanMessageControllerPlanPdfRequest']

/**
 * Лист плана пациенту («📤 Отправить план пациенту» → «Картинкой» / «PDF-файлом», у ассистента — «📷 Отправить листом»): картинка — в бот пациенту (POST …/plan/send-image, multipart, сервер шлёт фото и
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

/** Вид листа плана: по этапам, по зубам, по срочности. */
export type PlanView = 'stages' | 'teeth' | 'priority'

/** Что на листе плана: вид, цены, примечание, язык и «Подробно по зубам» второй страницей — общие для печати, картинки и PDF. */
export type PlanSheetOptions = { view: PlanView; withPrices: boolean; note: string; lang: 'ru' | 'ky'; details: boolean }

/** Вид листа → вид PDF на сервере. */
export const VIEW_PDF = { stages: 'STAGES', teeth: 'TEETH', priority: 'PRIORITY' } as const

/** Есть этап не «Желательно» (V267) — у листа есть вид «По срочности», и он по умолчанию. */
export function planPrioritized(steps: readonly Schemas['TreatmentStepView'][], variants?: readonly Schemas['PlanVariantsVariantView'][]): boolean {
  return priorityGrouped(steps.filter((s) => !s.doneAt)) || Boolean(variants?.some((v) => priorityGrouped((v.steps ?? []).filter((s) => !s.doneAt))))
}
