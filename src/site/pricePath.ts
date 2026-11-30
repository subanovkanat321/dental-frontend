/** Адрес страницы: /prices → список; /prices/<услуга>[/<город>] → страница услуги. */
export function pricePath(path = window.location.pathname): { slug: string | null; city: string | null } {
  const m = path.replace(/\/$/, '').match(/^\/prices(?:\/([a-z0-9-]+))?(?:\/([a-z0-9-]+))?$/)
  return { slug: m?.[1] ?? null, city: m?.[2] ?? null }
}

