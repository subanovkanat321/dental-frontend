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
 * «UI v3» (2026-12-16, проба нового дизайна в стиле сайта /about): `?ui=v3` или переключатель «Новый дизайн
 * (проба)» в «Оформлении» — класс `ui-v3` поверх `ui-v2` (правила — `src/ui-v3.css`), выбор помнится на
 * устройстве; `?ui=v2` возвращает обычный вид. Когда владелец одобрит — станет видом по умолчанию.
 */
export const UI_KEY = 'tish.ui'
const CLASS = 'ui-v2'
const CLASS_V3 = 'ui-v3'

type UiVersion = 'v1' | 'v2' | 'v3'

function fromUrl(search: string): UiVersion | null {
  const value = new URLSearchParams(search).get('ui')
  return value === 'v3' || value === 'v2' || value === 'v1' ? value : null
}

/** Какое оформление включить: параметр адреса (и запомнить его), иначе сохранённое, иначе новое (v2). */
export function uiVersion(search: string = window.location.search): UiVersion {
  const asked = fromUrl(search)
  try {
    // Помним отказ от v2 и пробу v3: 'v2' от превью (до 2026-11-25) читается как «по умолчанию» и стирается
    if (asked === 'v1' || asked === 'v3') localStorage.setItem(UI_KEY, asked)
    else if (asked === 'v2' || localStorage.getItem(UI_KEY) === 'v2') localStorage.removeItem(UI_KEY)
    const saved = localStorage.getItem(UI_KEY)
    return asked ?? (saved === 'v1' || saved === 'v3' ? saved : 'v2')
  } catch {
    // приватный режим: только по адресу, без памяти
    return asked ?? 'v2'
  }
}

/** До первой отрисовки (main.tsx): класс на <html>. */
export function applyUi(search?: string): void {
  const version = uiVersion(search)
  document.documentElement.classList.toggle(CLASS, version !== 'v1')
  document.documentElement.classList.toggle(CLASS_V3, version === 'v3')
}

/** Проба нового дизайна (v3) включена на этом устройстве. */
export function isUiV3(): boolean {
  return document.documentElement.classList.contains(CLASS_V3)
}

/** Переключатель «Новый дизайн (проба)»: включить или выключить v3 и сразу перекрасить. */
export function setUiV3(on: boolean): void {
  try {
    if (on) localStorage.setItem(UI_KEY, 'v3')
    else if (localStorage.getItem(UI_KEY) === 'v3') localStorage.removeItem(UI_KEY)
  } catch { /* приватный режим: только до перезагрузки */ }
  document.documentElement.classList.toggle(CLASS, true)
  document.documentElement.classList.toggle(CLASS_V3, on)
}

export function isUiV2(): boolean {
  return document.documentElement.classList.contains(CLASS)
}
