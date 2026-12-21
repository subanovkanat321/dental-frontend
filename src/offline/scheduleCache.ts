import type { Query, QueryClient } from '@tanstack/react-query'

import { ApiError } from '../api/client'

/**
 * Кэш расписания на телефоне (только в приложении из магазина): врач открывает приложение без интернета
 * (подвал, лифт, плохая связь) и видит свой день, а не пустой экран.
 *
 * Что храним: «кто вошёл» (['me'] — врачи клиники), приёмы дня и свободные окна — только вчера…через неделю.
 * Остальное (карточки, снимки, касса, медкарта) не храним совсем.
 *
 * Где и как: IndexedDB этого приложения, не localStorage; всё одним куском, зашифрованным AES-GCM. Ключ создаётся
 * на телефоне и не извлекается из браузера. Честно: ключ лежит на том же телефоне, поэтому это защита от
 * «заглянули в файлы», а не от взлома устройства; главная защита — блокировка телефона и Face ID (appLock.ts).
 * Срок жизни — 3 дня; «Выйти» и потерянный вход стирают всё.
 */
export const KEEP_MS = 3 * 24 * 3_600_000
const KEEP_DAYS_BACK = 1
const KEEP_DAYS_AHEAD = 7
const SAVE_DELAY_MS = 2_000
const MAX_ENTRIES = 80

type Entry = { key: unknown[]; data: unknown; at: number }
type Snapshot = { version: 1; entries: Entry[] }

/** Куда кладём: один зашифрованный кусок. В тестах — память, в приложении — IndexedDB. */
export type Vault = {
  read(): Promise<string | null>
  write(text: string): Promise<void>
  clear(): Promise<void>
}

const ymd = (ms: number): string => new Date(ms + 6 * 3_600_000).toISOString().slice(0, 10)

/** Нужно ли хранить этот запрос: «кто вошёл» и дни расписания в окне вокруг сегодня. */
export function worthKeeping(key: readonly unknown[], now: number): boolean {
  if (key[0] === 'me') return key.length === 1
  if (key[0] !== 'appointments' && key[0] !== 'slots') return false
  const date = key[1]
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false
  return date >= ymd(now - KEEP_DAYS_BACK * 86_400_000) && date <= ymd(now + KEEP_DAYS_AHEAD * 86_400_000)
}

/** Снимок того, что сейчас лежит в памяти React Query и стоит хранить. */
export function snapshotOf(client: QueryClient, now: number): Snapshot {
  const entries: Entry[] = []
  for (const q of client.getQueryCache().getAll()) {
    if (q.state.status !== 'success' || q.state.data === undefined) continue
    if (!worthKeeping(q.queryKey, now) || now - q.state.dataUpdatedAt > KEEP_MS) continue
    entries.push({ key: [...q.queryKey], data: q.state.data, at: q.state.dataUpdatedAt })
  }
  // Свежие — первыми; лишнее отбрасываем (место на телефоне не резиновое)
  entries.sort((a, b) => b.at - a.at)
  return { version: 1, entries: entries.slice(0, MAX_ENTRIES) }
}

/** Вернуть сохранённое в память React Query; то, что уже загружено заново, не трогаем. Сколько вернули. */
export async function restore(client: QueryClient, vault: Vault, now: number): Promise<number> {
  let snapshot: Snapshot
  try {
    const text = await vault.read()
    if (!text) return 0
    snapshot = JSON.parse(text) as Snapshot
  } catch {
    // повреждено или ключ потерян — начинаем с чистого листа
    await vault.clear().catch(() => {})
    return 0
  }
  if (snapshot.version !== 1 || !Array.isArray(snapshot.entries)) return 0
  let back = 0
  for (const e of snapshot.entries) {
    if (!Array.isArray(e.key) || !worthKeeping(e.key, now) || now - e.at > KEEP_MS) continue
    if (client.getQueryData(e.key) !== undefined) continue
    // updatedAt = когда данные были свежими: вернётся связь — React Query сразу перечитает
    client.setQueryData(e.key, e.data, { updatedAt: e.at })
    back++
  }
  return back
}

/** Все ли «следы» стёрты: выход, потерянный вход. */
export async function forget(vault: Vault = defaultVault()): Promise<void> {
  await vault.clear().catch(() => {})
}

/**
 * Включить кэш: вернуть сохранённое, дальше сохранять изменения (раз в пару секунд и когда приложение уходит в фон).
 * Потерян вход (['me'] ответил 401) — стереть: другой человек на этом телефоне чужое расписание не увидит.
 */
export async function startScheduleCache(client: QueryClient, vault: Vault = defaultVault(), now: () => number = Date.now): Promise<() => void> {
  let timer: ReturnType<typeof setTimeout> | undefined
  let stopped = false
  const save = () => {
    timer = undefined
    if (stopped) return
    const snapshot = snapshotOf(client, now())
    void (snapshot.entries.length === 0 ? vault.clear() : vault.write(JSON.stringify(snapshot))).catch(() => {})
  }
  const later = () => {
    if (timer === undefined) timer = setTimeout(save, SAVE_DELAY_MS)
  }
  const unsubscribe = client.getQueryCache().subscribe((event) => {
    const query: Query = event.query
    if (query.queryKey[0] === 'me' && query.state.error instanceof ApiError && query.state.error.status === 401) {
      void forget(vault)
      return
    }
    if (event.type === 'updated' && event.action.type === 'success' && worthKeeping(query.queryKey, now())) later()
  })
  const onHide = () => {
    if (document.visibilityState === 'hidden' && timer !== undefined) {
      clearTimeout(timer)
      save()
    }
  }
  document.addEventListener('visibilitychange', onHide)
  await restore(client, vault, now()).catch(() => 0)
  return () => {
    stopped = true
    unsubscribe()
    if (timer !== undefined) clearTimeout(timer)
    document.removeEventListener('visibilitychange', onHide)
  }
}

// ———————————————————————— шифрование и IndexedDB ————————————————————————

const DB = 'tish-offline'
const STORE = 'vault'

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB, 1)
    request.onupgradeneeded = () => request.result.createObjectStore(STORE)
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('IndexedDB'))
  })
}

async function idb<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open()
  try {
    return await new Promise<T>((resolve, reject) => {
      const request = run(db.transaction(STORE, mode).objectStore(STORE))
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error ?? new Error('IndexedDB'))
    })
  } finally {
    db.close()
  }
}

async function secret(create: boolean): Promise<CryptoKey | null> {
  const found = await idb<CryptoKey | undefined>('readonly', (s) => s.get('key'))
  if (found) return found
  if (!create) return null
  const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
  await idb('readwrite', (s) => s.put(key, 'key'))
  return key
}

const toBase64 = (bytes: Uint8Array): string => btoa(String.fromCharCode(...bytes))
const fromBase64 = (text: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(text), (c) => c.charCodeAt(0))

/** Зашифрованный кусок в IndexedDB этого приложения. */
export function idbVault(): Vault {
  return {
    async read() {
      const key = await secret(false)
      const packed = await idb<string | undefined>('readonly', (s) => s.get('data'))
      if (!key || !packed) return null
      const [iv, body] = packed.split('.')
      const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromBase64(iv!) }, key, fromBase64(body!))
      return new TextDecoder().decode(plain)
    },
    async write(text) {
      const key = await secret(true)
      const iv = crypto.getRandomValues(new Uint8Array(12))
      const body = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key!, new TextEncoder().encode(text)))
      // Куски — в base64 порциями: String.fromCharCode(...) на большом массиве переполняет стек
      let packed = ''
      for (let i = 0; i < body.length; i += 0x8000) packed += String.fromCharCode(...body.subarray(i, i + 0x8000))
      await idb('readwrite', (s) => s.put(`${toBase64(iv)}.${btoa(packed)}`, 'data'))
    },
    async clear() {
      await idb('readwrite', (s) => s.clear())
    },
  }
}

function defaultVault(): Vault {
  return idbVault()
}
