import { addDays, todayIn } from '../lib/time'

/** За сколько дней до конца срока материал попадает в «Срок годности» и подсвечивается. */
export const EXPIRY_SOON_DAYS = 30

type Expiry = { text: string; tone: 'bad' | 'wait' | 'hint'; soon: boolean }

/** '2027-03-05' → '05.03.2027'. */
export function expiryDate(date: string): string {
  const [y, m, d] = date.split('-')
  return `${d}.${m}.${y}`
}

function days(n: number): string {
  const tail = n % 100
  const last = n % 10
  return tail >= 11 && tail <= 14 ? 'дней' : last === 1 ? 'день' : last >= 2 && last <= 4 ? 'дня' : 'дней'
}

/**
 * «Годен до» материала (V367) словами: «просрочен», «истекает сегодня», «истекает через 12 дней» (до 30 дней — soon,
 * в фильтр «Срок годности»), дальше — «годен до 05.03.2027». Нет срока — null.
 */
export function expiryOf(expiresOn: string | null | undefined, today = todayIn()): Expiry | null {
  if (!expiresOn) return null
  if (expiresOn < today) return { text: 'просрочен', tone: 'bad', soon: true }
  if (expiresOn === today) return { text: 'истекает сегодня', tone: 'bad', soon: true }
  if (expiresOn <= addDays(today, EXPIRY_SOON_DAYS)) {
    const n = Math.round((Date.parse(`${expiresOn}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000)
    return { text: `истекает через ${n} ${days(n)}`, tone: 'wait', soon: true }
  }
  return { text: `годен до ${expiryDate(expiresOn)}`, tone: 'hint', soon: false }
}
