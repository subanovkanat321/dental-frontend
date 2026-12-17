import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import { api, ApiError, unwrap, upload, type Schemas } from '../api/client'
import { Select } from '../layout/Select'
import { useClose } from '../lib/useClose'
import { somText } from '../lib/time'
import { resizePhoto } from '../medical/thumb'
import { SERVICE_GROUPS, type ServiceGroup } from './services'

type Draft = Schemas['PricePhotosDraft']
type Saved = Schemas['PricePhotosSaved']

/** Как на сервере (PricePhotos): файлов за раз и размер одного файла. */
export const MAX_FILES = 5
const MAX_BYTES = 10 * 1024 * 1024

/** Строка черновика в правке: поля — строки ввода; on — галочка «Добавить» или «Обновить цену». */
type Line = {
  key: number
  on: boolean
  name: string
  price: string
  minutes: string
  group: ServiceGroup
  match?: Schemas['PricePhotosMatch']
}

function lines(draft: Draft): Line[] {
  return (draft.rows ?? []).map((r, i) => ({
    key: i,
    // Уже есть: «Обновить цену» — сама, только если у услуги цены не было; свою цену клиники без спроса не трогаем
    on: r.match ? r.priceSom != null && r.match.priceSom == null : true,
    name: r.name ?? '',
    price: r.priceSom == null ? '' : String(r.priceSom),
    minutes: r.durationMinutes == null ? '' : String(r.durationMinutes),
    group: r.group ?? 'OTHER',
    match: r.match,
  }))
}

/** Что не так со строкой (только у отмеченных): пусто — можно сохранять. */
function problem(l: Line): string {
  if (!l.name.trim()) return 'Укажите название'
  if (l.price.trim() && !/^\d+$/.test(l.price.trim())) return 'Цена — целое число сомов'
  if (l.match && !l.price.trim()) return 'Укажите новую цену'
  const m = Number(l.minutes)
  if (l.minutes.trim() && (!Number.isInteger(m) || m < 15 || m > 240)) return 'Время — от 15 до 240 минут'
  return ''
}

/**
 * «📷 Загрузить прайс (фото или PDF)»: руководитель выбирает до 5 фото или PDF, ИИ на сервере выписывает услуги с ценами
 * в черновик. Черновик живёт только здесь: правим, снимаем галочки, у совпадений — «Обновить цену». Сохраняет только
 * «Сохранить выбранные». Фото перед отправкой ужимаем (как снимки пациента), PDF уходит как есть.
 */
export function PricePhotoPanel({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  useClose(onClose)
  const client = useQueryClient()
  const [pickError, setPickError] = useState('')
  const [rows, setRows] = useState<Line[] | null>(null)
  const [cut, setCut] = useState(false)
  const read = useMutation<Draft, ApiError, File[]>({
    mutationFn: async (files) => {
      const form = new FormData()
      for (const f of files) {
        if (f.type === 'application/pdf') form.append('files', f, f.name)
        else form.append('files', await resizePhoto(f, 1600, 0.9), 'price.jpg')
      }
      return upload<Draft>('/api/clinic/import/price-photo', form)
    },
    onSuccess: (d) => {
      setRows(lines(d))
      setCut(d.cut)
    },
  })
  const save = useMutation<Saved, ApiError, Line[]>({
    mutationFn: (chosen) => unwrap(api.POST('/api/clinic/import/price-photo/save', {
      body: {
        items: chosen.map((l) => ({
          name: l.match?.name ?? l.name.trim(),
          priceSom: l.price.trim() ? Number(l.price) : undefined,
          durationMinutes: l.minutes.trim() ? Number(l.minutes) : undefined,
          group: l.group,
          updateId: l.match?.id,
        })),
      },
    })),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['service-types'] })
      onSaved()
    },
  })

  const pick = (list: FileList | null) => {
    setPickError('')
    const files = Array.from(list ?? [])
    if (!files.length) return
    if (files.length > MAX_FILES) return setPickError(`Не больше ${MAX_FILES} файлов за раз`)
    if (files.some((f) => f.size > MAX_BYTES)) return setPickError('Файл больше 10 МБ — сфотографируйте заново или разделите PDF')
    if (files.some((f) => f.type !== 'application/pdf' && !f.type.startsWith('image/'))) return setPickError('Можно фото или PDF')
    read.mutate(files)
  }
  const change = (key: number, patch: Partial<Line>) => setRows((prev) => prev?.map((l) => (l.key === key ? { ...l, ...patch } : l)) ?? null)
  const chosen = (rows ?? []).filter((l) => l.on)
  const bad = chosen.some((l) => problem(l))
  const added = save.data

  return (
    <aside className="panel wide" aria-label="Прайс из фото или PDF">
      <header className="panel-head">
        <div>
          <h2>Прайс из фото или PDF</h2>
          <span className="hint">ИИ выпишет услуги и цены — вы проверите и сохраните. Ничего не меняется без «Сохранить выбранные».</span>
        </div>
        <button type="button" className="btn ghost" aria-label="Закрыть" onClick={onClose}>✕</button>
      </header>

      {added ? (
        <section role="status">
          <p className="tone-ok">{`Готово: добавлено услуг — ${added.added}, обновлено цен — ${added.updated}`}
            {added.unchanged > 0 ? `, без изменений — ${added.unchanged}` : ''}.</p>
          <p className="hint small">Длительность, где её не было в прайсе, — 30 минут: поправьте в карточке услуги.</p>
          <button type="button" className="btn" onClick={onClose}>Закрыть</button>
        </section>
      ) : rows == null ? (
        <section className="price-photo-pick">
          <label className="btn primary price-photo-file">
            {read.isPending ? 'ИИ читает прайс…' : '📷 Выбрать фото или PDF'}
            <input type="file" accept="image/*,application/pdf" multiple className="sr-only" disabled={read.isPending}
              aria-label="Фото или PDF прайса" onChange={(e) => { pick(e.target.files); e.target.value = '' }} />
          </label>
          <p className="hint small">До {MAX_FILES} файлов, всего до 10 страниц. Снимайте ровно, при хорошем свете, чтобы цены читались.
            {read.isPending && ' Обычно до минуты.'}</p>
          {(pickError || read.error) && <p className="error" role="alert">{pickError || read.error?.message}</p>}
        </section>
      ) : (
        <>
          <p className="hint small">{`Нашли услуг: ${rows.length}. Отмечено: ${chosen.length}.`} Сверьте цены с прайсом — ИИ может ошибиться.
            {cut && ' Показаны первые 300 строк — остальное загрузите отдельно.'}</p>
          <ul className="price-photo-rows" aria-label="Черновик прайса">
            {rows.map((l) => {
              const p = l.on ? problem(l) : ''
              return (
                <li key={l.key} className={l.on ? 'price-photo-row is-on' : 'price-photo-row'}>
                  <label className="price-photo-check">
                    <input type="checkbox" checked={l.on} onChange={(e) => change(l.key, { on: e.target.checked })}
                      aria-label={`${l.match ? 'Обновить цену' : 'Добавить'}: ${l.name}`} />
                    <span className="small">{l.match ? 'Обновить цену' : 'Добавить'}</span>
                  </label>
                  {l.match ? (
                    <span className="price-photo-name">
                      <b>{l.match.name}</b>
                      <span className="hint small">{` · уже в прайсе${l.match.active ? '' : ' (скрыта)'}, сейчас ${l.match.priceSom == null ? 'без цены' : somText(l.match.priceSom)}`}</span>
                    </span>
                  ) : (
                    <input className="price-photo-name" aria-label={`Название: ${l.name}`} value={l.name} maxLength={100}
                      onChange={(e) => change(l.key, { name: e.target.value })} />
                  )}
                  <span className="price-photo-fields">
                    <label className="catalog-price">
                      <span className="hint">Цена</span>
                      <input type="number" min={0} inputMode="numeric" aria-label={`Цена: ${l.name}`} value={l.price}
                        onChange={(e) => change(l.key, { price: e.target.value })} />
                      <span className="hint">сом</span>
                    </label>
                    {!l.match && (
                      <>
                        <label className="catalog-price">
                          <span className="hint">Время</span>
                          <input type="number" min={15} max={240} step={5} inputMode="numeric" placeholder="30"
                            aria-label={`Время, минут: ${l.name}`} value={l.minutes} onChange={(e) => change(l.key, { minutes: e.target.value })} />
                          <span className="hint">мин</span>
                        </label>
                        <Select aria-label={`Раздел: ${l.name}`} value={l.group} onChange={(e) => change(l.key, { group: e.target.value as ServiceGroup })}>
                          {SERVICE_GROUPS.map(([code, label]) => <option key={code} value={code}>{label}</option>)}
                        </Select>
                      </>
                    )}
                  </span>
                  {p && <span className="error small">{p}</span>}
                </li>
              )
            })}
          </ul>
          {save.error && <p className="error" role="alert">{Object.values(save.error.fieldErrors)[0] ?? save.error.message}</p>}
          <div className="actions">
            <button type="button" className="btn primary" disabled={!chosen.length || bad || save.isPending}
              onClick={() => save.mutate(chosen)}>{save.isPending ? 'Сохраняем…' : `Сохранить выбранные (${chosen.length})`}</button>
            <button type="button" className="btn" disabled={save.isPending} onClick={() => { setRows(null); read.reset() }}>Другие файлы</button>
          </div>
        </>
      )}
    </aside>
  )
}
