import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { Loading } from '../layout/Loading'
import { SubHelp } from '../layout/PageHead'
import { SubHeader } from './SubHeader'

type Me = Schemas['BookingViewsMe']
type Settings = Schemas['VisitChecklistsSettings']
type Code = Schemas['VisitChecklistsAutoOption']['code']

/** Что значит пункт «по данным» — подсказка под ним. */
const AUTO_HINT: Record<Code, string> = {
  ANAMNESIS: 'отмечен, если анкету пациента обновили в день приёма',
  CONSENT: 'отмечен, если договор и согласие подписаны',
  PHOTO: 'отмечен, если снимок или фото загрузили в день приёма',
  NEXT_VISIT: 'отмечен, если пациент уже записан на следующий визит',
  RECOMMENDATIONS: 'отмечен, если отправили «Сообщение после приёма» или заполнили «Рекомендации» в заметке',
}

const MAX_ITEMS = 12

/**
 * «Настройки → Приём → Чек-лист приёма» (V374 бэкенда): что врач видит в карточке приёма. Пункты «по данным» Tish
 * отмечает сам — здесь только «показывать или нет»; свои пункты руководитель пишет, переставляет и убирает. Сохраняется
 * всё сразу кнопкой. Меняет руководитель (403 остальным).
 * С V410 (2026-12-11, владелец: «зачем нужен чек-лист?») — выключен, пока клиника не включит: «Показывать в карточке приёма».
 */
export function VisitChecklistPage({ me, onBack }: { me: Me; onBack: () => void }) {
  const client = useQueryClient()
  const settings = useQuery({ queryKey: ['visit-checklist-settings'], queryFn: () => unwrap(api.GET('/api/clinic/visit-checklist')), staleTime: 5 * 60_000 })
  // Правки до «Сохранить»; null — как на сервере
  const [draftAuto, setAuto] = useState<Code[] | null>(null)
  const [draftManual, setManual] = useState<string[] | null>(null)
  const [draftOn, setOn] = useState<boolean | null>(null)
  const [fresh, setFresh] = useState('')
  const auto = draftAuto ?? settings.data?.auto.filter((a) => a.on).map((a) => a.code) ?? null
  const manual = draftManual ?? settings.data?.manual ?? null
  const on = draftOn ?? settings.data?.enabled ?? false
  const save = useMutation<Settings, ApiError, void>({
    mutationFn: () => unwrap(api.PUT('/api/clinic/visit-checklist', { body: { auto: auto ?? [], manual: manual ?? [], enabled: on } })),
    onSuccess: (s) => {
      client.setQueryData(['visit-checklist-settings'], s)
      // Карточки приёма перечитают список
      void client.invalidateQueries({ queryKey: ['visit-checklist'] })
      setAuto(null)
      setManual(null)
      setOn(null)
    },
  })
  const admin = Boolean(me.admin)
  const list = manual ?? []
  const change = (next: string[]) => { save.reset(); setManual(next) }
  const move = (i: number, d: number) => {
    const next = [...list]
    const [x] = next.splice(i, 1)
    next.splice(i + d, 0, x!)
    change(next)
  }
  const add = () => {
    const title = fresh.trim()
    if (!title) return
    change([...list, title])
    setFresh('')
  }
  return (
    <section className="schedule-main settings visit-checklist-page">
      <SubHeader title="Чек-лист приёма" onBack={onBack}>
        <SubHelp title="Чек-лист приёма">Короткий список «что не забыть» в карточке приёма у врача и ассистента. Часть пунктов
          Tish отмечает сам по данным, свои пункты отмечают руками. Это подсказка: «Приём состоялся» можно отметить и с
          пустыми пунктами.</SubHelp>
      </SubHeader>
      {settings.isPending || auto == null ? (settings.error ? <p className="error" role="alert">{settings.error.message}</p> : <Loading />) : (
        <div className="card-block discount-form">
          <label className="radio-row">
            <input type="checkbox" checked={on} disabled={!admin || save.isPending} onChange={(e) => { save.reset(); setOn(e.target.checked) }} />
            <span><b>Показывать в карточке приёма</b><span className="hint small"> — выключен — в карточке чек-листа нет, пункты ниже сохраняются</span></span>
          </label>
          <h2>Tish отмечает сам</h2>
          <div className="radio-list">
            {settings.data!.auto.map((o) => (
              <label key={o.code} className="radio-row">
                <input type="checkbox" checked={auto.includes(o.code)} disabled={!admin || save.isPending}
                  onChange={(e) => { save.reset(); setAuto(e.target.checked ? [...auto, o.code] : auto.filter((c) => c !== o.code)) }} />
                <span><b>{o.title}</b><span className="hint small"> — {AUTO_HINT[o.code]}</span></span>
              </label>
            ))}
          </div>
          <h2>Свои пункты</h2>
          {list.length === 0 && <p className="hint small">Своих пунктов нет.</p>}
          <ul className="checklist-edit">
            {list.map((title, i) => (
              <li key={`${i}-${title}`} className="checklist-edit-row">
                <label className="field checklist-edit-field">
                  <input aria-label={`Пункт ${i + 1}`} value={title} maxLength={80} disabled={!admin || save.isPending}
                    onChange={(e) => change(list.map((t, j) => (j === i ? e.target.value : t)))} />
                </label>
                {admin && (
                  <span className="checklist-edit-actions">
                    <button type="button" className="btn small ghost" disabled={i === 0} aria-label={`Выше: ${title}`} onClick={() => move(i, -1)}>↑</button>
                    <button type="button" className="btn small ghost" disabled={i === list.length - 1} aria-label={`Ниже: ${title}`} onClick={() => move(i, 1)}>↓</button>
                    <button type="button" className="btn small ghost" aria-label={`Убрать: ${title}`} onClick={() => change(list.filter((_, j) => j !== i))}>✕</button>
                  </span>
                )}
              </li>
            ))}
          </ul>
          {admin && list.length < MAX_ITEMS && (
            <form className="checklist-edit-row" onSubmit={(e) => { e.preventDefault(); add() }}>
              <label className="field checklist-edit-field">
                <input aria-label="Новый пункт" placeholder="Например: Гигиена полости рта объяснена" value={fresh} maxLength={80}
                  onChange={(e) => setFresh(e.target.value)} />
              </label>
              <button type="submit" className="btn small" disabled={!fresh.trim()}>＋ Добавить</button>
            </form>
          )}
          <p className="hint small">Отметки старых приёмов остаются, даже если пункт убрать или переименовать.</p>
          {admin && (
            <button type="button" className="btn primary" disabled={save.isPending} onClick={() => save.mutate()}>Сохранить</button>
          )}
          {save.error && <p className="error" role="alert">{save.error.message}</p>}
          {save.isSuccess && <p className="tone-ok" role="status">✓ Сохранено</p>}
          {!admin && <p className="hint">Чек-лист настраивает руководитель клиники.</p>}
        </div>
      )}
    </section>
  )
}
