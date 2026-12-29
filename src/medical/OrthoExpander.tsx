import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { DateInput } from '../layout/DateInput'
import { Sheet } from '../layout/Sheet'
import { ask } from '../lib/confirm'
import { plural } from '../lib/plural'
import { todayIn } from '../lib/time'
import { dateText } from './ortho'
import { mmText, parseMm } from './orthoModels'
import './orthoModels.css'

type View = Schemas['OrthoExpandersView']
type Expander = Schemas['OrthoExpandersExpander']

const turnsWord = (n: number) => `${n} ${plural(n, 'поворот', 'поворота', 'поворотов')}`

/**
 * Расширитель нёба в блоке «Брекеты»: врач назначает, сколько раз в день крутить ключ и сколько всего, родитель отмечает
 * повороты в приложении, здесь видно сделанное и пропуски.
 */
export function OrthoExpanderSection({ patientId, readOnly }: { patientId: number; readOnly: boolean }) {
  const client = useQueryClient()
  const key = ['ortho-expander', patientId]
  const q = useQuery<View>({
    queryKey: key,
    queryFn: () => unwrap(api.GET('/api/patients/{patientId}/ortho/expander', { params: { path: { patientId } } })),
    retry: false,
  })
  const [open, setOpen] = useState(false)
  const finish = useMutation<View, ApiError>({
    mutationFn: () => unwrap(api.POST('/api/patients/{patientId}/ortho/expander/finish', { params: { path: { patientId } } })),
    onSuccess: (v) => client.setQueryData(key, v),
  })
  if (!q.data) return null
  const x = q.data.expander
  if (!x && readOnly) return null
  const last = x?.days[0]
  return (
    <div className={x ? 'ortho-models has-expander' : 'ortho-models'}>
      {x ? (
        <>
          <h4>Расширитель</h4>
          <div className="expander-now">
            <p><b>Сделано {x.done} из {x.total}</b> · ≈ {mmText(x.done * x.mmPerTurn)} мм</p>
            <progress max={x.total} value={x.done} aria-label="Сделано поворотов" />
            <p className="hint">
              {x.perDay === 1 ? 'Раз в день' : `${x.perDay} раза в день`}, с {dateText(x.startedOn)}.{' '}
              {last ? `Последняя отметка ${dateText(last.day)}.` : 'Отметок от пациента пока нет.'}
            </p>
            {x.done >= x.total ? <p role="status">Все повороты сделаны.</p>
              : x.behind > 0 && <p className="expander-behind" role="status">Отстают от схемы на {turnsWord(x.behind)}: уточните, крутят ли ключ или забывают отмечать.</p>}
          </div>
          {!readOnly && (
            <div className="model-actions">
              <button type="button" className="btn" onClick={() => setOpen(true)}>Изменить</button>
              <button type="button" className="btn" disabled={finish.isPending}
                onClick={async () => { if (await ask('Закончили крутить? Кнопка у пациента пропадёт, отметки останутся.', { ok: 'Закончили' })) finish.mutate() }}>
                Закончили крутить
              </button>
            </div>
          )}
          {finish.error && <p className="error" role="alert">{finish.error.message}</p>}
        </>
      ) : (
        <button type="button" className="btn" title="Пациент или родитель отмечает повороты ключа в приложении" onClick={() => setOpen(true)}>＋ Расширитель</button>
      )}
      {open && <ExpanderSheet patientId={patientId} expander={x ?? null} onSaved={(v) => { client.setQueryData(key, v); setOpen(false) }} onClose={() => setOpen(false)} />}
    </div>
  )
}

function ExpanderSheet({ patientId, expander, onSaved, onClose }: {
  patientId: number
  expander: Expander | null
  onSaved: (v: View) => void
  onClose: () => void
}) {
  const [startedOn, setStartedOn] = useState(expander?.startedOn ?? todayIn())
  const [perDay, setPerDay] = useState(expander?.perDay ?? 1)
  const [total, setTotal] = useState(expander ? String(expander.total) : '')
  const [mm, setMm] = useState(expander ? mmText2(expander.mmPerTurn) : '0,25')
  const [done, setDone] = useState(expander ? String(expander.done) : '')
  const n = Number(total)
  const step = parseMm(mm)
  const ready = Number.isInteger(n) && n > 0 && step != null
  const save = useMutation<View, ApiError>({
    mutationFn: () => unwrap(api.PUT('/api/patients/{patientId}/ortho/expander', {
      params: { path: { patientId } },
      // Число сделанных поворотов отправляем, только если врач его поменял: иначе затёрли бы отметку, пришедшую только что
      body: { startedOn, perDay, total: n, mmPerTurn: step!, done: expander && done !== '' && Number(done) !== expander.done ? Number(done) : undefined },
    })),
    onSuccess: onSaved,
  })
  const days = ready ? Math.ceil(n / perDay) : 0
  return (
    <Sheet label="Расширитель" title="Расширитель" onClose={onClose}>
      <form className="model-form" onSubmit={(e) => { e.preventDefault(); if (ready) save.mutate() }}>
        <p className="hint">Пациент или родитель увидит в приложении кнопку «Повернули ключ». Больше назначенного отметить не получится.</p>
        <div className="field"><span>Начать крутить</span><DateInput value={startedOn} onChange={(e) => setStartedOn(e.target.value)} aria-label="Начать крутить" /></div>
        <div className="field">
          <span id="expander-per-day">Раз в день</span>
          <div className="expander-times" role="group" aria-labelledby="expander-per-day">
            {[1, 2, 3, 4].map((k) => <button key={k} type="button" className="chip" aria-pressed={perDay === k} onClick={() => setPerDay(k)}>{k}</button>)}
          </div>
        </div>
        <div className="model-spaces">
          <label className="field"><span>Всего поворотов</span>
            <input inputMode="numeric" value={total} onChange={(e) => setTotal(e.target.value.replace(/\D/g, '').slice(0, 2))} />
          </label>
          <label className="field"><span>За поворот, мм</span>
            <input inputMode="decimal" value={mm} onChange={(e) => setMm(e.target.value.replace(/[^\d.,]/g, '').slice(0, 4))} />
          </label>
        </div>
        {expander && (
          <label className="field"><span>Уже сделано</span>
            <input inputMode="numeric" value={done} onChange={(e) => setDone(e.target.value.replace(/\D/g, '').slice(0, 2))} />
            <span className="hint">Поправьте, если крутили в кабинете или забывали отмечать</span>
          </label>
        )}
        {ready && <p role="status">Расширение ≈ {mmText(n * step)} мм за {days} {plural(days, 'день', 'дня', 'дней')}</p>}
        {save.error && <p className="error" role="alert">{save.error.message}</p>}
        <button type="submit" className="btn primary" disabled={!ready || save.isPending}>Сохранить</button>
      </form>
    </Sheet>
  )
}

const mmText2 = (v: number) => String(v).replace('.', ',')
