import type { Schemas } from '../api/client'

/** Канал зуба с рабочей длиной (V332): название, РДЗ в мм, мастер-файл ISO, ориентир. */
export type Canal = Schemas['ToothCanal']

/** Строка редактора: всё строками, как ввёл врач («20,5»), — в число переводим при сохранении. */
export type CanalDraft = { name: string; mm: string; file: string; ref: string; done?: boolean }

/** Пределы — те же, что проверяет сервер (ToothCanals): РДЗ 8–35 мм шагом 0,5, размеры файлов по ISO. */
/**
 * Этап про каналы — по названию: «канал», а ещё «пульпит», «периодонтит», «эндодонтия», «депульпирование», «корневых»,
 * «распломбировка» (2026-12-07, врач: «нет каналов в зубах в плане лечения» — в прайсе эндодонтия чаще называется по
 * диагнозу). Тот же список — на сервере (ServiceTypeView.canalTitle).
 */
export const CANAL_WORK = /канал|пульпит|периодонтит|эндодонт|депульп|корнев|распломб/i

export const MM_MIN = 8
export const MM_MAX = 35
export const ISO_SIZES = [6, 8, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60, 70, 80, 90, 100, 110, 120, 130, 140]

function upper(n: number): boolean {
  const q = Math.floor(n / 10)
  return q === 1 || q === 2 || q === 5 || q === 6
}

/**
 * Готовые названия каналов по типу зуба (FDI) и с чего начинать, когда врач нажал «＋ Каналы» — латиницей, как в
 * международной записи (врачи, 2026-12-07): верхний моляр — MB, DB, P (+ MB2), нижний — MB, ML, D (+ D2), верхний первый
 * премоляр — B и P, остальные премоляры — один «C» (можно добавить B и P/L), резцы и клыки — «C». Своё название — всегда
 * можно; записанные раньше кириллицей (МВ, ДВ, Н, К…) остаются и рисуются в своём корне (canalRoot).
 */
export function canalPresets(n: number): { names: string[]; start: string[] } {
  const pos = n % 10
  const primary = Math.floor(n / 10) >= 5
  const molar = primary ? pos >= 4 : pos >= 6
  if (molar) return upper(n) ? { names: ['MB', 'MB2', 'DB', 'P'], start: ['MB', 'DB', 'P'] } : { names: ['MB', 'ML', 'D', 'D2'], start: ['MB', 'ML', 'D'] }
  if (!primary && pos === 4 && upper(n)) return { names: ['B', 'P'], start: ['B', 'P'] }
  if (!primary && (pos === 4 || pos === 5)) return { names: ['C', 'B', upper(n) ? 'P' : 'L'], start: ['C'] }
  return { names: ['C'], start: ['C'] }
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
    ...(c.done ? { done: true } : {}),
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
        ...(d.done ? { done: true } : {}),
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
 * Зуб долечили не до конца (врач, 2026-12-28: «два канала полечили, третий не успели») — «каналы 2 из 3 (осталось D)».
 * Готовых не отмечали или готовы все — ''.
 */
export function canalsLeft(canals?: readonly Canal[] | null): string {
  const left = (canals ?? []).filter((c) => !c.done)
  const all = canals?.length ?? 0
  if (left.length === 0 || left.length === all) return ''
  return `каналы ${all - left.length} из ${all} (осталось ${left.map((c) => c.name).join(', ')})`
}

/** Галочки «готов» решают отметку зуба — то же правило, что на сервере: все — запломбированы, часть — ещё лечим. */
export function endoByDone<E extends string>(drafts: readonly CanalDraft[], endo: E): E | 'CANALS_FILLED' | 'PULP_REMOVED' {
  const named = drafts.filter((d) => d.name.trim())
  const done = named.filter((d) => d.done).length
  if (done) return done === named.length ? 'CANALS_FILLED' : 'PULP_REMOVED'
  return endo === 'CANALS_FILLED' ? 'PULP_REMOVED' : endo
}

/** Нажали отметку зуба — галочки за ней (как на сервере): «Каналы запломбированы» — готовы все; сняли её — ни одного. */
export function doneByEndo(drafts: CanalDraft[], endo: string): CanalDraft[] {
  const done = drafts.filter((d) => d.done).length
  if (!done || (endo === 'PULP_REMOVED' && done < drafts.length)) return drafts
  return drafts.map((d) => ({ ...d, done: endo === 'CANALS_FILLED' }))
}

/**
 * Коротко — в истории по визитам и карточке приёма: «3 канала · МВ 20,5 · ДВ 20 · Н 22 мм».
 * Без длин — «2 канала · Щ, Н». Пусто — ''. Лечение не закончено — впереди «каналы 2 из 3 (осталось D)».
 */
export function canalsText(canals?: readonly Canal[] | null): string {
  if (!canals?.length) return ''
  const part = canalsLeft(canals)
  if (part) return canals.some((c) => c.lengthMm != null) ? `${part} · ${canals.filter((c) => c.lengthMm != null).map((c) => `${c.name}\u00a0${formatMm(c.lengthMm!)}`).join(' · ')}\u00a0мм` : part
  const anyMm = canals.some((c) => c.lengthMm != null)
  if (!anyMm) return `${canalCount(canals.length)} · ${canals.map((c) => c.name).join(', ')}`
  return `${canalCount(canals.length)} · ${canals.map((c) => (c.lengthMm != null ? `${c.name}\u00a0${formatMm(c.lengthMm)}` : c.name)).join(' · ')}\u00a0мм`
}

/** Подробно — в медкарте: «3 канала: MB 20,5 мм #25 (щёчный бугор) · DB 20 мм · P 22 мм». */
export function canalsDetail(canals?: readonly Canal[] | null): string {
  if (!canals?.length) return ''
  return `${canalsLeft(canals) || canalCount(canals.length)}: ${canals.map((c) => [c.name, c.lengthMm != null ? `${formatMm(c.lengthMm)}\u00a0мм` : '',
    c.fileSize != null ? `#${c.fileSize}` : '', c.reference ? `(${c.reference})` : ''].filter(Boolean).join(' ')).join(' · ')}`
}

/**
 * Корень на рисунке зуба: mb/db — мезиальный и дистальный щёчные верхнего моляра, p — нёбный, m/d — мезиальный и
 * дистальный нижнего моляра, b/l — щёчный и нёбный (язычный) премоляра, c — единственный (центральный) корень.
 */
export type RootRole = 'mb' | 'db' | 'p' | 'm' | 'd' | 'b' | 'l' | 'c'

/** В какой корень по названию канала: «МВ2» → мезиальный щёчный и т. п.; своё название — null (по порядку). */
export function canalRoot(n: number, name?: string | null): RootRole | null {
  const key = (name ?? '').trim().toUpperCase().replace(/\s+/g, '').replace(/[0-9]+$/, '')
  const up = upper(n)
  switch (key) {
    case 'МВ': case 'MB': return up ? 'mb' : 'm'
    case 'МЛ': case 'ML': case 'М': case 'M': case 'МС': case 'ММ': case 'MM': return up ? 'mb' : 'm'
    case 'ДВ': case 'DB': return up ? 'db' : 'd'
    case 'Д': case 'D': case 'ДЛ': case 'DL': return up ? 'db' : 'd'
    case 'Н': case 'П': case 'P': return up ? 'p' : 'l'
    case 'Я': case 'Л': case 'L': return up ? 'p' : 'l'
    case 'Щ': case 'В': case 'B': return 'b'
    case 'К': case 'C': return 'c'
    default: return null
  }
}

/** Куда ещё можно, если такого корня на рисунке нет (у премоляра «Щ» — щёчный, у моляра — мезиальный щёчный и т. п.). */
const FALLBACK: Record<RootRole, RootRole[]> = {
  mb: ['m', 'b', 'c'], db: ['d', 'b', 'c'], p: ['l', 'c'], m: ['mb', 'b', 'c'], d: ['db', 'b', 'c'],
  b: ['mb', 'm', 'c'], l: ['p', 'c'], c: [],
}

/**
 * Каналы по корням рисунка: для каждого канала — номер корня (индекс в `roots`, -1 — посередине между корнями: «К» у
 * двухкорневого рисунка премоляра), место среди каналов того же корня (`slot` из `of`) — несколько линий в одном
 * корне рядом. Названия со своим корнем — в него; неизвестные — по порядку в наименее занятый корень.
 */
export function layoutCanals(n: number, canals: readonly Canal[], roots: readonly RootRole[]): { root: number; slot: number; of: number }[] {
  const picked = canals.map((c) => {
    const role = canalRoot(n, c.name)
    if (role == null || roots.length === 0) return null
    for (const r of [role, ...FALLBACK[role]]) {
      const i = roots.indexOf(r)
      if (i >= 0) return i
    }
    return role === 'c' && roots.length > 1 ? -1 : 0
  })
  const load = new Map<number, number>()
  for (const r of picked) if (r != null) load.set(r, (load.get(r) ?? 0) + 1)
  const rootOf = picked.map((r) => {
    if (r != null) return r
    let best = 0
    for (let i = 1; i < roots.length; i++) if ((load.get(i) ?? 0) < (load.get(best) ?? 0)) best = i
    load.set(best, (load.get(best) ?? 0) + 1)
    return best
  })
  const seen = new Map<number, number>()
  return rootOf.map((root) => {
    const slot = seen.get(root) ?? 0
    seen.set(root, slot + 1)
    return { root, slot, of: load.get(root) ?? 1 }
  })
}

/** Типичная длина зуба, мм (от режущего края или бугра до верхушки) — к ней относим РДЗ, рисуя канал. */
export function typicalLength(n: number): number {
  const pos = n % 10
  const up = upper(n)
  const permanent = up ? [23.5, 22, 27, 21.5, 21.5, 21, 20, 18] : [21, 21.5, 26, 22, 22, 21, 20, 19]
  const len = permanent[Math.min(Math.max(pos, 1), 8) - 1]!
  return Math.floor(n / 10) >= 5 ? Math.round(len * 0.7 * 2) / 2 : len
}

/**
 * Насколько глубоко рисовать канал: доля от «кончик коронки → верхушка корня». С РДЗ — РДЗ / типичная длина
 * (не дальше верхушки и не короче половины — рисунок общий, зуб пациента может быть длиннее или короче);
 * без РДЗ — null («длина не измерена»: рисуем пунктир до середины корня).
 */
export function canalDepth(n: number, mm?: number | null): number | null {
  if (mm == null || !Number.isFinite(mm)) return null
  return Math.min(1, Math.max(0.5, mm / typicalLength(n)))
}

/** Каналов у этапа плана лечения (V335 бэкенда) — от 1 до 6, как проверяет сервер (PlanCanals). */
export const PLAN_CANALS = [1, 2, 3, 4, 5, 6]

/**
 * Сколько каналов подставить в план по умолчанию — то же правило, что у сервера: записаны на карте зуба — их число,
 * иначе типичное для зуба по FDI (с чего начинает «＋ Каналы»): 17 → 3, 36 → 3, 14 → 2, 11 → 1.
 */
export function planCanalsDefault(n: number, chart?: readonly Canal[] | null): number {
  const onChart = chart?.length ?? 0
  return onChart >= 1 && onChart <= 6 ? onChart : canalPresets(n).start.length
}

/** По-кыргызски существительное после числа не меняется: «3 канал». */
export function canalCountKy(count: number): string {
  return `${count}\u00a0канал`
}

/** Ломаная по точкам канала — сглаженная (середины отрезков — квадратичные кривые), без углов на стыках полос. */
export function canalPath(points: readonly (readonly [number, number])[]): string {
  if (points.length < 2) return ''
  let d = `M${points[0]![0]} ${points[0]![1]}`
  for (let i = 1; i < points.length - 1; i++) {
    const [x, y] = points[i]!, [nx, ny] = points[i + 1]!
    d += `Q${x} ${y} ${(x + nx) / 2} ${(y + ny) / 2}`
  }
  const last = points[points.length - 1]!
  return `${d}L${last[0]} ${last[1]}`
}
