import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import { DateInput } from '../layout/DateInput'
import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { HelpHint } from '../help/HelpHint'
import { Loading } from '../layout/Loading'
import { Sheet } from '../layout/Sheet'
import { ask } from '../lib/confirm'
import { todayIn } from '../lib/time'
import { ProtocolBody } from '../medical/ProtocolSheet'
import { dayText } from '../medical/protocols'

type View = Schemas['TreatmentProtocolsView']

/**
 * «Платформа → Настройки → Протоколы лечения» (владелец): протоколы из сборки — выжимки официальных рекомендаций.
 * Клиники видят все протоколы (непроверенные — с пометкой «не проверен», и могут отметить своим врачом для себя);
 * отметка платформы «Проверено врачом» (ФИО и дата) — для всех клиник: владелец открывает выжимку, врач сверяет её с
 * источником по ссылке и номерам пунктов, владелец ставит отметку. Сначала — непроверенные.
 */
export function ProtocolsBox({ id }: { id?: string }) {
  const list = useQuery({ queryKey: ['platform-protocols'], queryFn: () => unwrap(api.GET('/api/platform/protocols')) })
  const [opened, setOpened] = useState<string | null>(null)
  const waiting = (list.data ?? []).filter((p) => !p.check).length
  return (
    <section className="card-block" id={id} aria-label="Протоколы лечения">
      <h2>Протоколы лечения<HelpHint title="Протоколы лечения">У диагноза в заметке приёма врач клиники видит
        «📋 Протокол» — выжимку клинических рекомендаций со ссылкой на источник. Пока нет отметки, клиники видят его с
        пометкой «не проверен» и могут проверить сами — для своей клиники. Отметка здесь — для всех клиник: откройте
        протокол, дайте врачу сверить его с источником по номерам пунктов и отметьте, кто и когда проверил. Изменился текст
        протокола — нужна новая проверка.</HelpHint></h2>
      {list.isPending ? <Loading /> : list.error ? <p className="error" role="alert">{list.error.message}</p>
        : !list.data.length ? <p className="hint">Протоколов пока нет: их добавляют в код из официальных рекомендаций (protocols/README.md).</p> : (
          <>
            <p className={waiting ? 'tone-wait strong' : 'hint'}>{waiting ? `Ждут проверки врачом: ${waiting} — клиники видят их с пометкой «не проверен»` : 'Все протоколы проверены врачом.'}</p>
            <ul className="plain-list">
              {list.data.map((p) => (
                <li key={p.id}>
                  <button type="button" className="row-link" onClick={() => setOpened(p.id)}>{p.title}</button>
                  <span className="hint small"> · {p.codes.join(', ')} · {p.sourceTitle}, {p.sourceYear} · </span>
                  {p.check ? <span className={p.check.due ? 'chip small s-wait' : 'chip small s-ok'}>{p.check.due ? 'Пора перепроверить' : `Проверен ${dayText(p.check.checkedOn)}`}</span>
                    : <span className="chip small s-wait">Черновик</span>}
                </li>
              ))}
            </ul>
          </>
        )}
      {opened && <ReviewSheet id={opened} onClose={() => setOpened(null)} />}
    </section>
  )
}

function ReviewSheet({ id, onClose }: { id: string; onClose: () => void }) {
  const client = useQueryClient()
  const view = useQuery({ queryKey: ['platform-protocol', id], queryFn: () => unwrap(api.GET('/api/platform/protocols/{id}', { params: { path: { id } } })) })
  const [doctorName, setDoctorName] = useState('')
  const [checkedOn, setCheckedOn] = useState(() => todayIn())
  const done = (saved: View) => {
    client.setQueryData(['platform-protocol', id], saved)
    void client.invalidateQueries({ queryKey: ['platform-protocols'] })
    void client.invalidateQueries({ queryKey: ['protocols'] })
  }
  const check = useMutation<View, ApiError>({
    mutationFn: () => unwrap(api.PUT('/api/platform/protocols/{id}/check', { params: { path: { id } }, body: { doctorName, checkedOn } })),
    onSuccess: done,
  })
  const uncheck = useMutation<View, ApiError>({
    mutationFn: () => unwrap(api.DELETE('/api/platform/protocols/{id}/check', { params: { path: { id } } })),
    onSuccess: done,
  })
  const v = view.data
  const err = check.error ?? uncheck.error
  return (
    <Sheet label={v ? `Проверка протокола: ${v.title}` : 'Проверка протокола'} title={v ? `📋 ${v.title}` : '📋 Протокол'} onClose={onClose} wide>
      {view.isPending ? <Loading /> : view.error ? <p className="error" role="alert">{view.error.message}</p> : v && (
        <>
          {v.reviewNote && <p className="notice tone-wait"><span className="notice-ico" aria-hidden="true">!</span><span>{v.reviewNote}</span></p>}
          <ProtocolBody view={v} platform />
          {v.plan.length > 0 && <p className="hint small">«Сделать планом»: {v.plan.map((s) => `этап ${s.stage} — ${s.title}`).join('; ')}</p>}
          {v.check ? (
            <div className="protocol-check">
              <button type="button" className="btn" disabled={uncheck.isPending}
                onClick={async () => { if (await ask('Снять отметку? У клиник протокол снова будет «не проверен» (кроме тех, кто проверил сам).')) uncheck.mutate() }}>Снять отметку</button>
            </div>
          ) : (
            <form className="protocol-check" aria-label="Проверено врачом" onSubmit={(e) => { e.preventDefault(); check.mutate() }}>
              <p className="small">Врач сверил каждый пункт с источником по ссылке и номерам пунктов:</p>
              <label className="field"><span>Кто проверил (ФИО врача)</span>
                <input value={doctorName} maxLength={120} placeholder="Фамилия И. О." autoComplete="off"
                  onChange={(e) => { check.reset(); setDoctorName(e.target.value) }} /></label>
              {check.error?.fieldErrors.doctorName && <p className="error small">{check.error.fieldErrors.doctorName}</p>}
              <label className="field"><span>Дата проверки</span>
                <DateInput value={checkedOn} max={todayIn()} onChange={(e) => { check.reset(); setCheckedOn(e.target.value) }} /></label>
              {check.error?.fieldErrors.checkedOn && <p className="error small">{check.error.fieldErrors.checkedOn}</p>}
              <button type="submit" className="btn primary" disabled={check.isPending || doctorName.trim().length < 3}>✓ Проверено врачом — для всех клиник</button>
            </form>
          )}
          {err && !Object.keys(err.fieldErrors).length && <p className="error small" role="alert">{err.message}</p>}
        </>
      )}
    </Sheet>
  )
}
