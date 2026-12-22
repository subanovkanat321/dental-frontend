import { useMe } from '../api/me'

/**
 * Руководитель скрыл от врачей телефон пациента (V509), и этот человек — врач без другой роли: сервер присылает номера
 * пустыми, а экран должен сказать «номер скрыт», а не «без номера» и не звать его добавить.
 */
export function usePhoneHidden(): boolean {
  return Boolean(useMe().data?.phoneHidden)
}
