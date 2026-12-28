import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { api, fetchBlob, unwrap, type ApiError, type Schemas } from '../api/client'
import { refreshExpenses } from '../cash/expenses'

export type LabOrder = Schemas['LabOrderView']
export type LabOrderDraft = Schemas['LabOrderDraft']
export type Lab = Schemas['LabView']
export type LabDraft = Schemas['LabDraft']
export type LabStatus = LabOrder['status']
export type LabKind = LabOrder['kind']
export type Expense = Schemas['ExpensesExpense']

/** Все запросы «Лаборатории» — под одним ключом: изменили заказ — обновились раздел, карточки пациента и приёма и долги. */
export const LAB = ['lab'] as const

export type OrderFilter = { fitted?: boolean; labId?: number; /** Только работы, у которых лаборатория не указана */ noLab?: boolean; doctorId?: number; patientId?: number; appointmentId?: number }

export function useLabOrders(params: OrderFilter, enabled = true) {
  return useQuery({
    queryKey: [...LAB, 'orders', params],
    queryFn: () => unwrap(api.GET('/api/lab-orders', { params: { query: params } })),
    enabled,
  })
}

export function useLabOrder(id: number | undefined) {
  return useQuery({
    queryKey: [...LAB, 'order', id],
    queryFn: () => unwrap(api.GET('/api/lab-orders/{id}', { params: { path: { id: id! } } })),
    enabled: id != null,
  })
}

/** Справочник лабораторий; all — и убранные из списка (нужны старым заказам). */
export function useLabs(all = false, enabled = true) {
  return useQuery({
    queryKey: [...LAB, 'labs', all],
    queryFn: () => unwrap(api.GET('/api/labs', { params: { query: { all } } })),
    enabled,
    staleTime: 60_000,
  })
}

/** Открытая страница лаборатории: прайс в наряде. Нет страницы или не открылась — наряд заполняют как раньше. */
export function useLabSite(code: string | undefined) {
  return useQuery({
    queryKey: [...LAB, 'site', code],
    queryFn: () => unwrap(api.GET('/web/labs/{code}', { params: { path: { code: code! } } })),
    enabled: code != null,
    staleTime: 5 * 60_000,
    retry: false,
  })
}

/** «Должны лабораториям» — только тем, кто видит расходы (сервер иначе 403). */
export function useLabDebts(enabled: boolean) {
  return useQuery({
    queryKey: [...LAB, 'debts'],
    queryFn: () => unwrap(api.GET('/api/lab-orders/debts')),
    enabled,
  })
}

/** Расходы на техника за последние месяцы, по которым работа в «Лаборатории» ещё не заведена. */
export function useExpensesWithoutWork(enabled: boolean) {
  return useQuery({
    queryKey: [...LAB, 'expenses'],
    queryFn: () => unwrap(api.GET('/api/lab-orders/expenses')),
    enabled,
  })
}

/** Будущие приёмы пациента — выбрать примерку. */
export function useVisits(patientId: number | undefined) {
  return useQuery({
    queryKey: [...LAB, 'visits', patientId],
    queryFn: () => unwrap(api.GET('/api/lab-orders/visits', { params: { query: { patientId: patientId! } } })),
    enabled: patientId != null,
  })
}

/**
 * Заказ как тело правки (PUT шлёт заказ целиком): поменять одно поле — примерку, цену — и не потерять остальные (цвет,
 * уточнение, заметку). Цену шлём, только если она видна (canMoney): иначе сервер её и не меняет.
 */
export function draftOf(o: LabOrder, patch: Partial<LabOrderDraft> = {}): LabOrderDraft {
  return {
    patientId: o.patientId, doctorId: o.doctorId, labId: o.labId, kind: o.kind, kindNote: o.kindNote, teeth: o.teeth, sentOn: o.sentOn,
    dueOn: o.dueOn, dueAt: o.dueAt, fittingAppointmentId: o.fittingAppointmentId, priceSom: o.canMoney ? o.priceSom : undefined, note: o.note,
    shade: o.shade, labNote: o.labNote, patientHint: o.patientHint, contactPhone: o.contactPhone, quantity: o.quantity,
    // Остальные работы (V339) — как были: PUT шлёт наряд целиком
    more: o.works?.slice(1).map(({ kind, kindNote, teeth, shade, quantity }) => ({ kind, kindNote, teeth, shade, quantity })),
    ...patch,
  }
}

/** Лаборатория по умолчанию в новом наряде: labId — последняя этого врача, иначе клиники (V339); labIds — последние самого врача. */
export function useRecentLab(doctorId: number | undefined, enabled = true) {
  return useQuery({
    queryKey: [...LAB, 'recent', doctorId],
    queryFn: () => unwrap(api.GET('/api/labs/recent', { params: { query: { doctorId } } })),
    enabled,
    staleTime: 60_000,
  })
}

function useInvalidate() {
  const client = useQueryClient()
  return () => client.invalidateQueries({ queryKey: LAB })
}

/** Вместе с работой записался (или пропал) расход: перечитать и «Кассу», и «Зарплату» ({@link refreshExpenses} — и лабораторию). */
function useRefreshMoney() {
  const client = useQueryClient()
  return () => refreshExpenses(client)
}

/** Создать (id нет) или изменить заказ. Расход идёт за ценой: записался, изменился или, если цену убрали, пропал. */
export function useSaveOrder() {
  const done = useInvalidate()
  const withMoney = useRefreshMoney()
  return useMutation<LabOrder, ApiError, { id?: number; body: LabOrderDraft }>({
    mutationFn: ({ id, body }) => unwrap(id == null
      ? api.POST('/api/lab-orders', { body })
      : api.PUT('/api/lab-orders/{id}', { params: { path: { id } }, body })),
    onSuccess: (saved, { body }) => (saved.expenseId != null || body.priceSom == null ? withMoney() : done()),
  })
}

export function useOrderStatus() {
  const done = useInvalidate()
  return useMutation<LabOrder, ApiError, { id: number; status: LabStatus; reason?: string; dueOn?: string }>({
    mutationFn: ({ id, ...body }) => unwrap(api.POST('/api/lab-orders/{id}/status', { params: { path: { id } }, body })),
    onSettled: done,
  })
}

/**
 * «Оплатить технику» / «Записать расход» (expense — записать новый расход; expenseId — он уже записан, связать с ним; priceSom —
 * сумма, которую подтвердил сотрудник: станет ценой работы) и «Отменить оплату» (keepExpense — расход остаётся).
 */
export function usePay() {
  const done = useRefreshMoney()
  return useMutation<LabOrder, ApiError, { id: number; paid: boolean; expense?: boolean; expenseId?: number; priceSom?: number; keepExpense?: boolean }>({
    mutationFn: ({ id, paid, keepExpense, ...body }) => unwrap(paid
      ? api.POST('/api/lab-orders/{id}/pay', { params: { path: { id } }, body })
      : api.DELETE('/api/lab-orders/{id}/pay', { params: { path: { id }, query: { keepExpense } } })),
    onSettled: done,
  })
}

/** «Новая ссылка для лаборатории»: прежняя перестаёт открываться (в базе — хеш секрета, старую не показать). */
export function useLabLink() {
  const done = useInvalidate()
  return useMutation<Schemas['LabControllerLabLink'], ApiError, number>({
    mutationFn: (id) => unwrap(api.POST('/api/lab-orders/{id}/link', { params: { path: { id } } })),
    onSuccess: done,
  })
}

/** «Ссылка на наряды»: одна постоянная ссылка лаборатории на все её работы; прежняя перестаёт открываться. */
export function useBoardLink() {
  const done = useInvalidate()
  return useMutation<Schemas['LabControllerBoardLink'], ApiError, number>({
    mutationFn: (id) => unwrap(api.POST('/api/labs/{id}/link', { params: { path: { id } } })),
    onSuccess: done,
  })
}

export function useDeleteOrder() {
  const done = useRefreshMoney()
  return useMutation<unknown, ApiError, { id: number; keepExpense?: boolean }>({
    mutationFn: ({ id, keepExpense }) => unwrap(api.DELETE('/api/lab-orders/{id}', { params: { path: { id }, query: { keepExpense } } })),
    onSettled: done,
  })
}

export function useSaveLab() {
  const done = useInvalidate()
  return useMutation<Lab, ApiError, { id?: number; body: LabDraft }>({
    mutationFn: ({ id, body }) => unwrap(id == null
      ? api.POST('/api/labs', { body })
      : api.PUT('/api/labs/{id}', { params: { path: { id } }, body })),
    onSuccess: done,
  })
}

export function useArchiveLab() {
  const done = useInvalidate()
  return useMutation<unknown, ApiError, number>({
    mutationFn: (id) => unwrap(api.DELETE('/api/labs/{id}', { params: { path: { id } } })),
    onSettled: done,
  })
}

/** «📄 PDF наряда» (2026-12-17): лист A4 для лаборатории — пациент только кодом наряда, без цены (собирает сервер). */
export function labPdf(id: number): Promise<Blob> {
  return fetchBlob(`/api/lab-orders/${id}/pdf`)
}
