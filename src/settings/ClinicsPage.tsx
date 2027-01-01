import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'

import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { ask } from '../lib/confirm'
import { addDays, dayTitle, dateOf, timeOf, todayIn } from '../lib/time'
import { Loading } from '../layout/Loading'
import { MY_CLINICS_KEY, switchClinic, useMyClinics } from '../layout/myClinics'
import { INVITE_KEY } from '../invite/joinHere'
import { Branches } from './Branches'
import { SubHeader } from './SubHeader'
import './clinics.css'

type Me = Schemas['BookingViewsMe']
type Place = Schemas['DoctorSeatControllerPlaceView']
type Item = Schemas['MyClinicsAgendaItem']

/** Сколько дней показывает сводка «Мои приёмы во всех клиниках». */
export const AGENDA_DAYS = 7

/**
 * «Я → Мои клиники» (ADR 0017 и 0021 бэкенда): сотрудник работает в нескольких клиниках Tish одним входом. Здесь — его
 * клиники и переход между ними, руководителю — сводка по всем его клиникам и филиалы ({@link Branches}), врачу — «Мои
 * приёмы во всех клиниках» (только свои: время, пациент, клиника, пересечения) и «Подключить клинику» по
 * ссылке-приглашению от руководителя той клиники.
 */
export function ClinicsPage({ me, onBack }: { me: Me; onBack: () => void }) {
  const clinics = useMyClinics(me)
  return (
    <section className="settings mine-page">
      <SubHeader title="Мои клиники" onBack={onBack} />
      {clinics.isPending ? <Loading /> : clinics.error ? <p className="error">{clinics.error.message}</p> : (
        <div className="my-clinics">
          <ClinicList places={clinics.data.clinics} />
          {me.admin && <Branches doctor={me.doctorId != null} />}
          {clinics.data.clinics.length > 1 && clinics.data.clinics.some((c) => c.doctor) && <Agenda places={clinics.data.clinics} />}
          {clinics.data.canJoin && <JoinClinic single={clinics.data.clinics.length <= 1} doctor={clinics.data.clinics.some((c) => c.doctor)} />}
        </div>
      )}
    </section>
  )
}

/** Индекс клиники для цвета метки: одна и та же клиника — один цвет на всех экранах. */
function toneOf(places: Place[], clinicId: number): number {
  return Math.max(0, places.findIndex((p) => p.clinicId === clinicId)) % 4
}

const ROLE: Record<string, string> = { ADMIN: 'руководитель', RECEPTION: 'регистратура', ASSISTANT: 'ассистент' }

/** Кем человек работает в клинике: «руководитель, врач». */
function roleHere(p: Place): string {
  return [p.role && ROLE[p.role], p.doctor && 'врач'].filter(Boolean).join(', ')
}

function ClinicList({ places }: { places: Place[] }) {
  const client = useQueryClient()
  const go = useMutation<void, ApiError, number>({ mutationFn: (id) => switchClinic(id) })
  const leave = useMutation<unknown, ApiError, number>({
    mutationFn: (id) => unwrap(api.DELETE('/api/me/clinics/{clinicId}', { params: { path: { clinicId: id } } })),
    onSuccess: () => void client.invalidateQueries({ queryKey: MY_CLINICS_KEY }),
  })
  const error = go.error ?? leave.error
  return (
    <div className="card-block">
      <h2>Где я работаю</h2>
      <ul className="my-clinics-list">
        {places.map((p) => (
          <li key={p.clinicId} className={p.current ? 'current' : undefined}>
            <span className="clinic-dot" data-tone={toneOf(places, p.clinicId)} aria-hidden="true" />
            <span className="my-clinic-text">
              <strong>{p.clinicName}</strong>
              <span className="hint">{roleHere(p)}</span>
            </span>
            {p.current
              ? <span className="my-clinic-now">Вы здесь</span>
              : (
                <span className="my-clinic-actions">
                  <button type="button" className="btn" disabled={go.isPending} onClick={() => go.mutate(p.clinicId)}>Перейти</button>
                  {/* Из клиники, где он сейчас, не выйти: сначала перейти в другую */}
                  {!p.home && (
                    <button type="button" className="btn ghost danger-text" disabled={leave.isPending}
                      onClick={() => void ask(`Выйти из клиники «${p.clinicName}»? Приёмы и записи останутся клинике, но входить в неё вы больше не сможете — только по новому приглашению.`)
                        .then((ok) => ok && leave.mutate(p.clinicId))}>Выйти</button>
                  )}
                </span>
              )}
          </li>
        ))}
      </ul>
      {places.length > 1 && (
        <p className="hint">В каждой клинике видны только её пациенты и записи. Перешли — откроется расписание выбранной клиники.</p>
      )}
      {error && <p className="error" role="alert">{error.message}</p>}
    </div>
  )
}

/** «Мои приёмы во всех клиниках» на неделю вперёд: по дням, у каждого приёма — клиника; пересечения подсвечены. */
function Agenda({ places }: { places: Place[] }) {
  const from = todayIn()
  const agenda = useQuery({
    queryKey: ['my-clinics-agenda', from],
    queryFn: () => unwrap(api.GET('/api/me/clinics/agenda', { params: { query: { from, days: AGENDA_DAYS } } })),
  })
  const days = Array.from({ length: AGENDA_DAYS }, (_, i) => addDays(from, i))
  const overlaps = agenda.data?.items.filter((i) => i.overlap).length ?? 0
  return (
    <div className="card-block">
      <h2>Мои приёмы во всех клиниках</h2>
      <p className="hint">Только ваши приёмы на 7 дней — время, пациент и клиника. Записывать и переносить — в самой клинике.</p>
      {agenda.isPending ? <Loading /> : agenda.error ? <p className="error">{agenda.error.message}</p> : (
        <>
          {overlaps > 0 && <p className="my-clinics-warn" role="status">Есть приёмы в одно время в разных клиниках — проверьте отмеченные.</p>}
          {agenda.data.items.length === 0 && <p className="hint">На неделю приёмов нет.</p>}
          {days.map((day) => {
            const items = agenda.data.items.filter((i) => dateOf(i.start) === day)
            if (items.length === 0) return null
            return (
              <div key={day} className="my-agenda-day">
                <h3>{dayTitle(day)}</h3>
                <ul>
                  {items.map((i) => <AgendaRow key={i.appointmentId} item={i} tone={toneOf(places, i.clinicId)} />)}
                </ul>
              </div>
            )
          })}
        </>
      )}
    </div>
  )
}

const STATUS: Record<string, string> = { DONE: 'принят', NO_SHOW: 'неявка' }

function AgendaRow({ item: i, tone }: { item: Item; tone: number }) {
  return (
    <li className={i.overlap ? 'overlap' : undefined}>
      <span className="my-agenda-time">{timeOf(i.start)}–{timeOf(i.end)}</span>
      <span className="my-agenda-who">{i.patientName}{STATUS[i.status] && <span className="hint"> · {STATUS[i.status]}</span>}</span>
      <span className="clinic-chip" data-tone={tone}>{i.clinicName}</span>
      {i.overlap && <span className="my-agenda-overlap">Пересекается с приёмом в другой клинике</span>}
    </li>
  )
}

/**
 * «Подключить клинику»: вставить ссылку-приглашение → кто и кем приглашает → «Подключить» (это и есть согласие человека).
 * Пришёл со страницы приглашения («Уже работаете в Tish?») — ссылка подставлена и проверена сама.
 */
function JoinClinic({ single, doctor }: { single: boolean; doctor: boolean }) {
  const client = useQueryClient()
  const [link, setLink] = useState('')
  const preview = useMutation<Schemas['DoctorSeatControllerPreviewView'], ApiError, string>({
    mutationFn: (l) => unwrap(api.POST('/api/me/clinics/preview', { body: { link: l } })),
  })
  const join = useMutation<Place, ApiError, string>({
    mutationFn: (l) => unwrap(api.POST('/api/me/clinics/join', { body: { link: l } })),
    onSuccess: () => { setLink(''); preview.reset(); void client.invalidateQueries({ queryKey: MY_CLINICS_KEY }) },
  })
  const error = preview.error ?? join.error
  const { mutate: check } = preview
  useEffect(() => {
    const code = sessionStorage.getItem(INVITE_KEY)
    if (!code) return
    sessionStorage.removeItem(INVITE_KEY)
    check(code)
  }, [check])
  // Код в адресе страницы приглашения уже есть, поле пустое — подключаем то, что проверили
  const checked = preview.variables ?? link
  return (
    <div className="card-block">
      <h2>Подключить клинику</h2>
      <p className="hint">{single ? 'Работаете ещё в одной клинике на Tish? ' : ''}Попросите её руководителя прислать ссылку-приглашение
        («Клиника → Персонал»). Откройте её и нажмите «Подключить эту к своему входу» — или вставьте ссылку сюда. В Telegram бот сам
        предложит «✅ Подключить клинику».{doctor ? ' Ваши фото и профиль врача придут в новую клинику сами.' : ''}</p>
      {join.isSuccess && <p className="tone-ok" role="status">Клиника «{join.data.clinicName}» подключена — перейти в неё можно выше.</p>}
      {preview.data ? (
        <div className="my-clinics-offer">
          <p>Клиника <strong>«{preview.data.clinicName}»</strong> приглашает вас {preview.data.as} ({preview.data.doctorName}). Подключить её к вашему входу?
            Пациенты и данные клиник не смешиваются.</p>
          <div className="actions">
            <button type="button" className="btn primary" disabled={join.isPending} onClick={() => join.mutate(checked)}>✅ Подключить</button>
            <button type="button" className="btn ghost" onClick={() => preview.reset()}>Отмена</button>
          </div>
        </div>
      ) : (
        <form className="my-clinics-join" onSubmit={(e) => { e.preventDefault(); if (link.trim()) preview.mutate(link.trim()) }}>
          <label className="field"><span>Ссылка-приглашение</span>
            <input type="text" placeholder="https://tish.kg/invite#join_…" value={link} onChange={(e) => setLink(e.target.value)} autoComplete="off" /></label>
          <button type="submit" className="btn" disabled={!link.trim() || preview.isPending}>Проверить</button>
        </form>
      )}
      {error && <p className="error" role="alert">{error.message}</p>}
    </div>
  )
}
