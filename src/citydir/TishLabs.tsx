import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { api, unwrap, type ApiError, type Schemas } from '../api/client'
import { LAB } from '../lab/api'
import { labPath, labUrl } from '../lib/labSite'
import { brandInitial } from '../lib/clinicSite'
import { plural } from '../lib/plural'
import { inTelegram } from '../lib/telegram'
import { somText } from '../lib/time'

type Card = Schemas['LabPageViewsCard']

/** Лаборатории со своей страницей в Tish — все города сразу: их немного, а город меняют чипом. */
function useTishLabs() {
  return useQuery({
    queryKey: ['city-directory', 'tish-labs'],
    queryFn: () => unwrap(api.GET('/api/labs/sites', { params: { query: {} } })),
    staleTime: 60_000,
  })
}

/**
 * «Лаборатории в Tish» — над карточками 2ГИС: у этих есть свой кабинет, поэтому наряд придёт им сразу, а клиника увидит «Принят»,
 * «В работе» и «Готово». Город не указан — показываем в любом: иначе такую лабораторию не найти.
 */
export function TishLabs({ city, words }: { city: string | undefined; words: string[] }) {
  const labs = useTishLabs()
  const client = useQueryClient()
  const add = useMutation<Schemas['LabClientViewsJoined'], ApiError, string>({
    mutationFn: (code) => unwrap(api.POST('/api/labs/invite', { body: { code } })),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['city-directory'] })
      void client.invalidateQueries({ queryKey: LAB })
    },
  })
  const shown = (labs.data ?? []).filter((l) => {
    const text = [l.name, l.city, l.address, l.about].join(' ').toLowerCase()
    return (!l.city || !city || l.city === city) && words.every((w) => text.includes(w))
  })
  if (shown.length === 0) return null
  return (
    <section className="tish-labs" aria-labelledby="tish-labs">
      <h3 id="tish-labs">Лаборатории в Tish</h3>
      <p className="hint small">Наряд сразу придёт им в кабинет, а вы увидите «Принят», «В работе» и «Готово» без звонков.</p>
      <ul className="city-dir-list">
        {shown.map((l) => <TishLab key={l.code} lab={l} busy={add.isPending && add.variables === l.code} onAdd={() => add.mutate(l.code)} />)}
      </ul>
      {add.error && <p className="error" role="alert">{add.error.message}</p>}
    </section>
  )
}

function TishLab({ lab: l, busy, onAdd }: { lab: Card; busy: boolean; onAdd: () => void }) {
  const about = [l.works > 0 && `${l.works} ${plural(l.works, 'работа', 'работы', 'работ')} в прайсе`, l.fromSom != null && `от ${somText(l.fromSom)}`].filter(Boolean).join(' · ')
  return (
    <li className="city-card tish-lab">
      {l.photo ? <img className="tish-lab-photo" src={l.photo} alt="" loading="lazy" /> : <span className="tish-lab-photo" aria-hidden="true">{brandInitial(l.name)}</span>}
      <div className="tish-lab-text">
        <strong>{l.name}</strong>
        {l.test && <p className="hint small">Пример для знакомства — работ не делает</p>}
        {(l.city || l.address) && <p className="hint small">{[l.city, l.address].filter(Boolean).join(' · ')}</p>}
        {about && <p className="num">{about}</p>}
      </div>
      <div className="city-actions">
        <a className="btn small" href={labPath(l.code)} target="_blank" rel="noopener noreferrer" onClick={inTelegram(labUrl(l.code))}>Прайс и фото работ</a>
        {l.added ? <span className="city-mine" role="status">✓ уже у вас</span>
          : <button type="button" className="btn small primary city-add" disabled={busy} onClick={onAdd}>＋ Добавить к себе</button>}
      </div>
    </li>
  )
}
