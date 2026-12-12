import { useEffect, useState } from 'react'

import type { Schemas } from '../api/client'
import { getJson } from './web'

type Stats = Schemas['PublicStatsControllerStats']

const num = (n: number) => new Intl.NumberFormat('ru-RU').format(n)
const one = (n: number) => new Intl.NumberFormat('ru-RU', { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(n)

/** «клиника / клиники / клиник» по числу. */
function clinicsRu(n: number): string {
  const d = n % 10
  const dd = n % 100
  if (d === 1 && dd !== 11) return 'клиника'
  if (d >= 2 && d <= 4 && (dd < 12 || dd > 14)) return 'клиники'
  return 'клиник'
}

const TEXTS = {
  ru: {
    label: 'Tish в цифрах',
    clinics: (n: number) => [num(n), `${clinicsRu(n)} в каталоге`],
    visits: (n: number) => [`${num(n)}+`, 'приёмов прошло через Tish'],
    rating: (r: number, n: number) => [`★ ${one(r)}`, `по ${num(n)}+ оценкам после приёма`],
  },
  ky: {
    label: 'Tish сандарда',
    clinics: (n: number) => [num(n), 'клиника каталогдо'],
    visits: (n: number) => [`${num(n)}+`, 'кабыл алуу Tish аркылуу өттү'],
    rating: (r: number, n: number) => [`★ ${one(r)}`, `кабыл алуудан кийинки ${num(n)}+ баа боюнча`],
  },
  en: {
    label: 'Tish in numbers',
    clinics: (n: number) => [new Intl.NumberFormat('en-GB').format(n), n === 1 ? 'clinic in the catalog' : 'clinics in the catalog'],
    visits: (n: number) => [`${new Intl.NumberFormat('en-GB').format(n)}+`, 'visits booked through Tish'],
    rating: (r: number, n: number) => [`★ ${r.toFixed(1)}`, `from ${new Intl.NumberFormat('en-GB').format(n)}+ ratings after visits`],
  },
}

/**
 * «Tish в цифрах» в первом экране главной (идеи с zenova-med.com, 2026-12-02 — но честно): только настоящие числа с
 * сервера (/web/stats — клиники каталога, приёмы «Состоялся», средняя оценка после приёма). Маленькие числа сервер не
 * присылает — их нет и здесь; нет ни одного числа или нет ответа — блока нет.
 */
export function HomeStats({ lang }: { lang: 'ru' | 'ky' | 'en' }) {
  const [stats, setStats] = useState<Stats | null>(null)
  useEffect(() => {
    void getJson<Stats>('/web/stats').then(({ data }) => setStats(data ?? null))
  }, [])
  const t = TEXTS[lang]
  // Каждое число — одна аккуратная «таблетка» в строку: «🦷 6 клиник в каталоге» (владелец 2026-12-12 с телефона: голая
  // крупная «6» своей строкой и подпись под ней выглядели оборванными). Клиники — ссылка в каталог /clinics.
  const items = [
    stats?.clinics ? { key: 'clinics', icon: '🦷', text: t.clinics(stats.clinics), href: '/clinics' } : null,
    stats?.visits ? { key: 'visits', icon: '', text: t.visits(stats.visits) } : null,
    stats?.rating && stats.ratings ? { key: 'rating', icon: '', text: t.rating(stats.rating, stats.ratings) } : null,
  ].filter((x) => x != null)
  if (!items.length) return null
  return (
    <ul className="home-stats" aria-label={t.label}>
      {items.map(({ key, icon, text: [value, text], href }) => {
        const body = <>{icon && <span className="home-stat-ico" aria-hidden="true">{icon}</span>}<strong>{value}</strong> {text}</>
        return <li key={key}>{href ? <a className="home-stat" href={href}>{body}<span className="home-stat-go" aria-hidden="true">→</span></a> : <span className="home-stat">{body}</span>}</li>
      })}
    </ul>
  )
}
