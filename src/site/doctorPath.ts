/** Адрес страницы врача /c/<код>/d/<id> → код клиники и id врача; не тот адрес — пусто. */
export function doctorPath(path = window.location.pathname): { code: string | null; id: number | null } {
  const m = path.replace(/\/$/, '').match(/^\/c\/([A-Za-z0-9_-]+)\/d\/(\d{1,18})$/)
  return { code: m?.[1] ?? null, id: m ? Number(m[2]) : null }
}
