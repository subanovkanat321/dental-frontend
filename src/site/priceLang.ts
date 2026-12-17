import { useSiteLang, type SiteLang } from './web'

/** Язык страниц цен и статей: русский и кыргызский (English у них пока нет — показываем по-русски). */
export type PriceLang = 'ru' | 'ky'

/**
 * Язык страниц цен (/prices) и статей (/articles): как у остальных страниц сайта (?lang= → выбранный раньше → язык браузера),
 * но выбор ещё и в адресе (?lang=ky, русский — без параметра). Адрес кыргызской версии — тот же, что в hreflang и карте
 * сайта у бэкенда (SeoController): ссылкой «на кыргызском» можно поделиться, перезагрузка не сбрасывает язык.
 */
export function usePriceLang(): [PriceLang, (l: SiteLang) => void] {
  const [lang, setLang] = useSiteLang()
  return [lang, (next) => {
    setLang(next)
    try {
      const url = new URL(window.location.href)
      if (next === 'ky') url.searchParams.set('lang', 'ky')
      else url.searchParams.delete('lang')
      window.history.replaceState(window.history.state, '', url)
    } catch {
      // адрес не поменять (фрейм) — язык всё равно сменится
    }
  }]
}

/** Ссылка на страницу цен или статью на том же языке: «/prices/implantaciya?lang=ky». */
export function langHref(href: string, lang: PriceLang): string {
  return lang === 'ky' ? `${href}${href.includes('?') ? '&' : '?'}lang=ky` : href
}

/** Параметр языка к запросу данных (/web/prices, /web/articles): бэкенд присылает подписи на этом языке. */
export function langParam(lang: PriceLang, query = ''): string {
  const p = new URLSearchParams(query)
  if (lang === 'ky') p.set('lang', 'ky')
  const s = p.toString()
  return s ? `?${s}` : ''
}
