import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import { api, unwrap, type ApiError, type Schemas } from '../api/client'
import { Fold } from '../layout/Fold'
import { Loading } from '../layout/Loading'
import { ask } from '../lib/confirm'
import { labPath } from '../lib/labSite'

type Row = Schemas['LabPageViewsModerated']
const KEY = ['platform', 'labs'] as const

/**
 * «Платформа → Настройки → Страницы лабораторий»: что лаборатории показывают всем на tish.kg/lab/… Тексты и фото они пишут сами,
 * поэтому неподходящую страницу команда скрывает — и возвращает, когда исправили.
 */
export function LabSitesBox() {
  const [open, setOpen] = useState(false)
  const client = useQueryClient()
  const list = useQuery({ queryKey: KEY, queryFn: () => unwrap(api.GET('/api/platform/labs')), enabled: open })
  const block = useMutation<Row[], ApiError, { code: string; blocked: boolean }>({
    mutationFn: ({ code, blocked }) => unwrap(api.PUT('/api/platform/labs/{code}/blocked', { params: { path: { code } }, body: { blocked } })),
    onSuccess: (rows) => client.setQueryData(KEY, rows),
  })
  const shown = list.data?.filter((l) => l.published && !l.blocked).length
  const toggle = async (l: Row) => {
    if (l.blocked || await ask(`Скрыть страницу «${l.name}»? По ссылке и в справочнике её больше не увидят, кабинет продолжит работать.`, { ok: 'Скрыть' })) block.mutate({ code: l.code, blocked: !l.blocked })
  }
  return (
    <section className="card-block city-admin">
      <Fold title="Страницы лабораторий" label="Страницы лабораторий" onToggle={setOpen} meta={list.data ? `${list.data.length} · открыто ${shown}` : undefined}>
        {list.isPending && <Loading />}
        {list.error && <p className="error" role="alert">{list.error.message}</p>}
        {list.data?.length === 0 && <p className="hint">Пока ни одна лаборатория не сделала свою страницу.</p>}
        {(list.data?.length ?? 0) > 0 && (
          <ul className="dir-list" aria-label="Страницы лабораторий">
            {list.data!.map((l) => (
              <li key={l.code}>
                <span className="dir-item">
                  <strong>{l.published && !l.blocked ? <a href={labPath(l.code)} target="_blank" rel="noopener noreferrer">{l.name}</a> : l.name}</strong>
                  {l.blocked ? <span className="chip small">скрыта нами</span> : !l.published && <span className="chip small">закрыта</span>}
                  <span className="hint small">{[l.city, `работ в прайсе: ${l.works}`, `фото: ${l.photos}`].filter(Boolean).join(' · ')}</span>
                </span>
                <span className="dir-item-actions">
                  <button type="button" className="btn ghost small" disabled={block.isPending} onClick={() => void toggle(l)}>{l.blocked ? 'Показать' : 'Скрыть'}</button>
                </span>
              </li>
            ))}
          </ul>
        )}
        {block.error && <p className="error" role="alert">{block.error.message}</p>}
      </Fold>
    </section>
  )
}
