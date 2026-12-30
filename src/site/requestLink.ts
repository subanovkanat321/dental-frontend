/**
 * Ссылка клиники на заявку живёт в готовом сообщении WhatsApp. Пациент мог уйти на «Мою заявку», не отправив его, — до
 * закрытия вкладки помним, какая ссылка к какой заявке: страница пациента соберёт то же сообщение. На сервере обе
 * ссылки — только отпечатками, вторую он не вернёт.
 */
const KEY = 'tish.request'

export const requestUrl = (token: string) => `${window.location.origin}/z#${token}`

export function keepLinks(patientToken: string, clinicToken: string): void {
  try {
    sessionStorage.setItem(KEY, `${patientToken} ${clinicToken}`)
  } catch {
    // приватный режим — сообщение уйдёт без ссылки
  }
}

export function clinicLinkOf(patientToken: string): string | null {
  try {
    const [patient, clinic] = (sessionStorage.getItem(KEY) ?? '').split(' ')
    return patient === patientToken && clinic ? requestUrl(clinic) : null
  } catch {
    return null
  }
}
