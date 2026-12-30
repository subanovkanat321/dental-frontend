/** «instagram.com/x, site.kg» из справочника города → ссылки с https://. */
export function siteLinks(site: string | null | undefined): { href: string; text: string }[] {
  return (site ?? '').split(',').map((s) => s.trim()).filter(Boolean)
    .map((s) => ({ href: /^https?:\/\//.test(s) ? s : `https://${s}`, text: s.replace(/^https?:\/\//, '') }))
}
