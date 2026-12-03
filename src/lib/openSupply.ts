const KEY = 'crm.openSupply'

/**
 * Открыть карточку материала на «Складе» после перехода туда (из карточки приёма: «Не хватило: … Внести остаток?»).
 * Номер материала — не личные данные; sessionStorage — на эту вкладку.
 */
export function openSupplyLater(id: number) {
  try {
    sessionStorage.setItem(KEY, String(id))
  } catch {
    // нет хранилища — откроется просто склад
  }
}

/** Номер материала, который просили открыть, — и забыть его (открываем один раз). */
export function takeSupplyToOpen(): number | null {
  try {
    const v = sessionStorage.getItem(KEY)
    sessionStorage.removeItem(KEY)
    return v && /^\d+$/.test(v) ? Number(v) : null
  } catch {
    return null
  }
}
