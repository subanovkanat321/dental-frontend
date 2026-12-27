import { useEffect, useState } from 'react'

import { labCodeOf, labTitle, type LabSiteData } from '../../lib/labSite'
import { Loading } from '../../layout/Loading'
import { LangSwitch } from '../LangSwitch'
import { SiteHeader } from '../SiteHeader'
import { getJson, useSiteLang } from '../web'
import { LabSiteHeader, LabSiteView } from './LabSiteView'
import { siteText } from './labSiteTexts'

/**
 * Страница лаборатории tish.kg/lab/<код> (V563 бэкенда) — её сайт для клиник: прайс, фото работ, как передать работу и контакты.
 * Без входа; открыта, только если лаборатория сама нажала «Открыть страницу».
 */
export function LabSite() {
  const [lang, setLang] = useSiteLang()
  const t = siteText(lang)
  const code = labCodeOf(window.location.pathname)
  const [state, setState] = useState<{ site: LabSiteData | null; problem: 'gone' | 'failed' | null }>({ site: null, problem: code ? null : 'gone' })
  useEffect(() => {
    if (code) void getJson<LabSiteData>(`/web/labs/${code}`).then(({ status, data }) => setState({ site: data, problem: data ? null : status === 404 ? 'gone' : 'failed' }))
  }, [code])
  const { site, problem } = state
  useEffect(() => {
    if (site) document.title = labTitle(site.name, site.city, lang)
  }, [site, lang])
  const langs = <LangSwitch lang={lang} onChange={setLang} compact />
  if (site) return <LabSiteView site={site} lang={lang} header={<LabSiteHeader site={site} lang={lang}>{langs}</LabSiteHeader>} />
  return (
    <main className="site-page clinic-site">
      <header className="cs-header"><div className="cs-wrap cs-header-row"><SiteHeader back={t('toTish')}>{langs}</SiteHeader></div></header>
      {!problem ? <Loading className="site-message" text={t('loading')} /> : problem === 'failed' ? <p className="site-message">{t('failed')}</p> : (
        <div className="cs-wrap narrow ls-gone"><h1>{t('gone')}</h1><p>{t('goneHint')}</p><a className="btn" href="/">{t('toTish')}</a></div>
      )}
    </main>
  )
}
