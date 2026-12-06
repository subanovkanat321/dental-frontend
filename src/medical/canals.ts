import type { Schemas } from '../api/client'

/** Канал зуба с рабочей длиной (V332): название, РДЗ в мм, мастер-файл ISO, ориентир. */
export type Canal = Schemas['ToothCanal']

/** Строка редактора: всё строками, как ввёл врач («20,5»), — в число переводим при сохранении. */
export type CanalDraft = { name: string; mm: string; file: string; ref: string }

/** Пределы — те же, что проверяет сервер (ToothCanals): РДЗ 8–35 мм шагом 0,5, размеры файлов по ISO. */
export const MM_MIN = 8
export const MM_MAX = 35
export const ISO_SIZES = [6, 8, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60, 70, 80, 90, 100, 110, 120, 130, 140]

function upper(n: number): boolean {
  const q = Math.floor(n / 10)
  return q === 1 || q === 2 || q === 5 || q === 6
}

/**
 * Готовые названия каналов по типу зуба (FDI) и с чего начинать, когда врач нажал «＋ Каналы»:
 * верхний моляр — МВ, ДВ, Н (+ МВ2), нижний — МВ, МЛ, Д (+ Д2), верхний первый премоляр — Щ и Н,
 * остальные премоляры — один «К» (можно добавить Щ и Н/Я), резцы и клыки — «К». Своё название — всегда можно.
 */
export function canalPresets(n: number): { names: string[]; start: string[] } {
  const pos = n % 10
  const primary = Math.floor(n / 10) >= 5
  const molar = primary ? pos >= 4 : pos >= 6
  if (molar) return upper(n) ? { names: ['МВ', 'МВ2', 'ДВ', 'Н'], start: ['МВ', 'ДВ', 'Н'] } : { names: ['МВ', 'МЛ', 'Д', 'Д2'], start: ['МВ', 'МЛ', 'Д'] }
  if (!primary && pos === 4 && upper(n)) return { names: ['Щ', 'Н'], start: ['Щ', 'Н'] }
  if (!primary && (pos === 4 || pos === 5)) return { names: ['К', 'Щ', upper(n) ? 'Н' : 'Я'], start: ['К'] }
  return { names: ['К'], start: ['К'] }
}

/** «1 канал», «3 канала», «5 каналов». */
export function canalCount(count: number): string {
  const d = count % 10
  const dd = count % 100
  const word = d === 1 && dd !== 11 ? 'канал' : d >= 2 && d <= 4 && (dd < 12 || dd > 14) ? 'канала' : 'каналов'
  return `${count}\u00a0${word}`
}

/** 20.5 → «20,5»: по-русски, с запятой. */
export function formatMm(mm: number): string {
  return String(mm).replace('.', ',')
}

/** «20,5» и «20.5» → 20.5; пусто — undefined; не число — NaN. */
export function parseMm(text: string): number | undefined {
  const t = text.trim().replace(',', '.')
  if (!t) return undefined
  return /^\d+(\.\d+)?$/.test(t) ? Number(t) : Number.NaN
}

export function toDrafts(canals?: readonly Canal[] | null): CanalDraft[] {
  return (canals ?? []).map((c) => ({
    name: c.name ?? '', mm: c.lengthMm != null ? formatMm(c.lengthMm) : '', file: c.fileSize != null ? String(c.fileSize) : '', ref: c.reference ?? '',
  }))
}

/** Для запроса: пустые строки (ничего не ввели) отбрасываем, числа — из строк. Проверяет сервер, здесь только перевод. */
export function fromDrafts(drafts: readonly CanalDraft[]): Canal[] {
  return drafts
    .filter((d) => d.name.trim() || d.mm.trim() || d.file.trim() || d.ref.trim())
    .map((d) => {
      const mm = parseMm(d.mm)
      const file = d.file.trim() ? Number(d.file.trim()) : undefined
      return {
        name: d.name.trim(),
        ...(mm != null ? { lengthMm: mm } : {}),
        ...(file != null ? { fileSize: file } : {}),
        ...(d.ref.trim() ? { reference: d.ref.trim() } : {}),
      }
    })
}

/** Ошибка строки — сразу под ней, не дожидаясь сервера; null — всё хорошо. */
export function draftError(d: CanalDraft): string | null {
  if (!d.name.trim() && (d.mm.trim() || d.file.trim() || d.ref.trim())) return 'Назовите канал'
  const mm = parseMm(d.mm)
  if (mm != null && (Number.isNaN(mm) || mm < MM_MIN || mm > MM_MAX)) return `РДЗ — от ${MM_MIN} до ${MM_MAX} мм`
  if (mm != null && !Number.isInteger(mm * 2)) return 'РДЗ — с шагом 0,5 мм: 20 или 20,5'
  if (d.file.trim() && !ISO_SIZES.includes(Number(d.file.trim()))) return 'Размер файла — по ISO: 10, 15, 20, 25…'
  return null
}

/** Изменились ли каналы против того, с чего начали: не изменились — не отправляем (на карте и в приёме останутся как были). */
export function sameCanals(a: readonly CanalDraft[], b: readonly CanalDraft[]): boolean {
  return JSON.stringify(fromDrafts(a)) === JSON.stringify(fromDrafts(b))
}

/**
 * Коротко — в истории по визитам и карточке приёма: «3 канала · МВ 20,5 · ДВ 20 · Н 22 мм».
 * Без длин — «2 канала · Щ, Н». Пусто — ''.
 */
export function canalsText(canals?: readonly Canal[] | null): string {
  if (!canals?.length) return ''
  const anyMm = canals.some((c) => c.lengthMm != null)
  if (!anyMm) return `${canalCount(canals.length)} · ${canals.map((c) => c.name).join(', ')}`
  return `${canalCount(canals.length)} · ${canals.map((c) => (c.lengthMm != null ? `${c.name}\u00a0${formatMm(c.lengthMm)}` : c.name)).join(' · ')}\u00a0мм`
}

/** Подробно — в медкарте: «3 канала: МВ 20,5 мм #25 (щёчный бугор) · ДВ 20 мм · Н 22 мм». */
export function canalsDetail(canals?: readonly Canal[] | null): string {
  if (!canals?.length) return ''
  return `${canalCount(canals.length)}: ${canals.map((c) => [c.name, c.lengthMm != null ? `${formatMm(c.lengthMm)}\u00a0мм` : '',
    c.fileSize != null ? `#${c.fileSize}` : '', c.reference ? `(${c.reference})` : ''].filter(Boolean).join(' ')).join(' · ')}`
}
