import { VERIFIED_TEXTS } from './verified'

/** «✓ Проверена Tish» — значок с подсказкой (тексты — lib/verified). */
export function VerifiedBadge({ lang, className }: { lang: 'ru' | 'ky' | 'en'; className: string }) {
  const t = VERIFIED_TEXTS[lang]
  return <span className={className} title={t.hint} aria-label={`${t.badge}. ${t.hint}`}>{t.badge}</span>
}
