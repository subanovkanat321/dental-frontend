import type { T } from '../i18n'
import { loadDays, streakOf } from './brushing'
import { CareEntry } from './CareEntry'

/** Вход в «🪥 Чистка зубов»: есть серия — «Серия: 5 дн. подряд», нет — «Таймер по четвертям рта». */
export function BrushEntry({ t, onClick }: { t: T; onClick: () => void }) {
  const streak = streakOf(loadDays())
  return <CareEntry icon="🪥" title={t('brushOpen')} hint={streak > 0 ? t('brushStreakHint', { n: streak }) : t('brushOpenHint')} onClick={onClick} />
}
