/**
 * Запас для старых браузеров (2026-12-18, ошибка с компьютера клиники: Windows, Chrome 90): `.at()` у массивов и строк —
 * с Chrome 92, а мы пишем `list.at(-1)`. Без запаса экран падал «… .at is not a function». Подключается первым в main.tsx
 * и site/mount.tsx — до остального кода. Новый браузер ничего не меняет: метод уже есть.
 */
export function at<T>(this: ArrayLike<T>, index: number): T | undefined {
  const n = Math.trunc(index) || 0
  const i = n < 0 ? this.length + n : n
  return i < 0 || i >= this.length ? undefined : this[i]
}

/** Поставить .at() туда, где его нет (у нового браузера — уже есть, не трогаем). */
export function installAt(targets: { prototype: object }[]): void {
  for (const target of targets) {
    if (!('at' in target.prototype)) {
      Object.defineProperty(target.prototype, 'at', { value: at, writable: true, configurable: true, enumerable: false })
    }
  }
}

installAt([Array, String, Int8Array, Uint8Array, Uint8ClampedArray, Int16Array, Uint16Array,
  Int32Array, Uint32Array, Float32Array, Float64Array])
