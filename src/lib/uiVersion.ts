/**
 * Оформление «UI v2» (docs/ui-v2.md): крупные заголовки, белые карточки на светлом тонированном фоне,
 * плавающее нижнее меню. С 2026-11-25 оно по умолчанию. Старый вид (v1) — запасной выход на время
 * перехода: `?ui=v1` включает его и запоминает на устройстве (флаг в localStorage — удобство, не данные
 * пациента), `?ui=v2` возвращает новый и забывает выбор.
 *
 * Включённое оформление — класс `ui-v2` на <html>: все его правила — в `src/ui-v2*.css` под `.ui-v2`,
 * токены — в `tokens.css`. Компоненты почти не знают о нём; где разметка всё же разная (заголовок
 * пункта «Настроек», нижнее меню телефона, кнопка в пустом списке) — `isUiV2()`.
 *
 * «UI v3» (стиль сайта /about): с 2026-12-16 проба, с 2026-12-16 — вид по умолчанию: класс `ui-v3` поверх `ui-v2`
 * (правила — `src/ui-v3*.css`, `src/patient/patientV3.css`). Отказ — `?ui=v2` или «Новый дизайн» в «Оформлении»:
 * значение `v2-classic` помнится на устройстве. Флаг пробы «v3» и превью «v2» (до 2026-11-25) читаются как «по
 * умолчанию» и стираются.
 */
export const UI_KEY = 'tish.ui'
const CLASS = 'ui-v2'
const CLASS_V3 = 'ui-v3'
/** Отказ от v3 на устройстве: остаётся оформление v2 без стиля сайта. */
const CLASSIC = 'v2-classic'

type UiVersion = 'v1' | 'v2' | 'v3'

function fromUrl(search: string): UiVersion | null {
  const value = new URLSearchParams(search).get('ui')
  return value === 'v3' || value === 'v2' || value === 'v1' ? value : null
}

/** Какое оформление включить: параметр адреса (и запомнить его), иначе сохранённое, иначе по умолчанию (v3). */
export function uiVersion(search: string = window.location.search): UiVersion {
  const asked = fromUrl(search)
  try {
    if (asked === 'v1') localStorage.setItem(UI_KEY, 'v1')
    else if (asked === 'v2') localStorage.setItem(UI_KEY, CLASSIC)
    else if (asked === 'v3') localStorage.removeItem(UI_KEY)
    const saved = localStorage.getItem(UI_KEY)
    if (saved !== null && saved !== 'v1' && saved !== CLASSIC) localStorage.removeItem(UI_KEY)
    return asked ?? (saved === 'v1' ? 'v1' : saved === CLASSIC ? 'v2' : 'v3')
  } catch {
    // приватный режим: только по адресу, без памяти
    return asked ?? 'v3'
  }
}

/** До первой отрисовки (main.tsx): класс на <html>. */
export function applyUi(search?: string): void {
  const version = uiVersion(search)
  document.documentElement.classList.toggle(CLASS, version !== 'v1')
  document.documentElement.classList.toggle(CLASS_V3, version === 'v3')
}

/** Новый дизайн (v3) включён на этом устройстве. */
export function isUiV3(): boolean {
  return document.documentElement.classList.contains(CLASS_V3)
}

/** Переключатель «Новый дизайн Tish»: выключить — классический вид на этом устройстве; сразу перекрасить. */
export function setUiV3(on: boolean): void {
  try {
    if (on) localStorage.removeItem(UI_KEY)
    else localStorage.setItem(UI_KEY, CLASSIC)
  } catch { /* приватный режим: только до перезагрузки */ }
  document.documentElement.classList.toggle(CLASS, true)
  document.documentElement.classList.toggle(CLASS_V3, on)
}

export function isUiV2(): boolean {
  return document.documentElement.classList.contains(CLASS)
}
