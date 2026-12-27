import { useEffect } from 'react'

import { Loading } from '../../layout/Loading'
import type { LabSiteData } from '../../lib/labSite'
import { useKept, useLab } from './labContext'
import { LabIcon } from './LabIcon'
import { pageText } from './labPageTexts'
import { LabSiteView } from './LabSiteView'
import { useMyPage, type PageDraft } from './useMyPage'

/** «Как её увидят»: та же страница, что у клиник, — и закрытая, и с правками, которые ещё не сохранили. Ссылки наружу здесь не работают. */
export function LabPagePreview() {
  const { lang, tr, data } = useLab()
  const t = pageText(lang)
  const { mine, failed } = useMyPage()
  const [draft] = useKept<PageDraft>('page')
  useEffect(() => { document.title = `${tr('myPage')} — Tish` }, [tr])
  const back = <a className="btn small" href="#/page"><LabIcon name="back" size={18} />{t('back')}</a>
  if (!mine) return <main className="site-page">{failed ? <p className="site-message">{t('pageFailed')} {back}</p> : <Loading className="site-message" />}</main>
  const own = { ...mine, ...draft }
  const text = (s?: string) => s?.trim() || undefined
  const site: LabSiteData = {
    code: mine.code ?? '', name: text(own.name) ?? tr('noName'), city: text(own.city), address: text(own.address), hours: text(own.hours), about: text(own.about), instagram: text(own.instagram),
    phone: mine.phone, prices: data.own.prices, photos: mine.photos,
  }
  return (
    <div onClickCapture={(e) => {
      const link = (e.target as Element).closest('a')
      if (!link || link.getAttribute('href')?.startsWith('#')) return
      e.preventDefault()
      e.stopPropagation()
    }}>
      <LabSiteView site={site} lang={lang} header={<div className="ls-preview">{back}<strong>{t('preview')}</strong></div>} />
    </div>
  )
}
