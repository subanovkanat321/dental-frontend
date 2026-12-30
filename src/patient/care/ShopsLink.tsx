import { LineIcon } from '../../layout/LineIcon'
import { inTelegram } from '../../lib/telegram'
import { isShop, useCityPlaces } from '../../site/cityPlacesData'
import { PaIcon } from '../app/ui'
import type { Lang, T } from '../i18n'

/**
 * «Где купить щётку, ёршики, ирригатор» — вкладка «Магазины» каталога tish.kg/clinics: рядом с таймером чистки и под памятками
 * врача, где эти вещи и названы. Магазинов в каталоге нет (или нет сети) — ссылки нет: вести было бы некуда.
 */
export function ShopsLink({ t, lang, small = false }: { t: T; lang: Lang; small?: boolean }) {
  const { places } = useCityPlaces()
  if (!places.some(isShop)) return null
  const url = `${window.location.origin}/clinics?tab=shops${lang === 'ky' ? '&lang=ky' : ''}`
  const link = { href: url, target: '_blank', rel: 'noopener noreferrer', onClick: inTelegram(url) }
  if (small) return <a className="link shops-small" {...link}><LineIcon name="pin" size={18} />{t('shopsWhere')}</a>
  return (
    <a className="pa-row shops-row" {...link}>
      <PaIcon icon="pin" tone="care" />
      <span className="pa-row-text"><strong>{t('shopsWhere')}</strong><span className="pa-hint">{t('shopsHint')}</span></span>
      <LineIcon name="next" size={18} className="line-ico pa-chevron" />
    </a>
  )
}
