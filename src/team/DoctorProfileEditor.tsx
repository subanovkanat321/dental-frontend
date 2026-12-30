import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type ChangeEvent, type FormEvent, type ReactNode } from 'react'

import { api, ApiError, unwrap, upload, type Schemas } from '../api/client'
import { HelpHint } from '../help/HelpHint'
import { Spinner } from '../layout/Loading'
import { SaveBar } from '../layout/SaveBar'
import { useDirty } from '../lib/unsaved'
import { resizePhoto } from '../medical/thumb'
import { DoctorArt } from '../lib/DoctorArt'
import { defaultDoctorAbout } from '../lib/doctorAbout'
import { NameNote } from '../lib/NameNote'
import { DoctorArtPicker } from './DoctorArtPicker'
import { DoctorPatientPhone } from './DoctorPatientPhone'
import { clinicPhoneFor, doctorRights, refreshDoctors } from './doctorRights'
import { DoctorSiteProfile } from './DoctorSiteProfile'
import type { Doctor } from './PhoneParts'
import { choiceOf, ROLE_CHOICES } from './staffRoles'
import './cards.css'

type Me = Schemas['BookingViewsMe']

/**
 * Профиль врача для пациентов — ОДИН редактор на два места (просьба владельца 2026-12-02: «пусть будет и там и там,
 * одни и те же данные»): карточка врача в «Клиника → Персонал» и «Мой профиль» врача. Оба места рисуют
 * {@link DoctorPatientsEditor} и {@link DoctorSiteEditor} из этого файла — те же поля, проверки, адреса и ключи
 * кэша: сохранили в одном месте — другое показывает новое сразу (имя и фото — ['doctors-admin'] и ['me'];
 * «Профиль на сайте» — ['doctor-site-profile', id], специализация в списке врачей — ['me'];
 * «Телефон для пациентов» — ['doctor-patient-phone', id]).
 */

function firstError(e: ApiError | null): string | null {
  return e ? Object.values(e.fieldErrors)[0] ?? e.message : null
}

/** Подсказка у чужого вошедшего врача: профиль для пациентов он ведёт сам. */
export const SELF_PROFILE_HINT = 'Фото, имя и «о себе» врач заполняет сам — в «Моём профиле» (нажать на себя внизу меню).'

/**
 * «Для пациентов»: фото, имя, «Кратко о себе» (видят в боте) и «Телефон для пациентов». Кто не может править — видит
 * только для чтения. who — подпись у фото («Мой профиль»: имя и «это вы»).
 */
export function DoctorPatientsEditor({ doctor: d, me, who }: { doctor: Doctor; me: Me; who?: ReactNode }) {
  const client = useQueryClient()
  const { self, editsProfile, editsWork } = doctorRights(d, me)
  return (
    <>
      {editsProfile
        ? <ProfileForm key={d.id} doctor={d} draft={!self} onSaved={() => refreshDoctors(client)} who={who} />
        : <ProfileView doctor={d} />}
      {/* «Рисунок, пока нет фото»: мужчина / женщина / по фамилии — сам врач и руководитель (как «Профиль на сайте») */}
      {editsWork && !d.photoUrl && <DoctorArtPicker key={`art-${d.id}`} doctor={d} onSaved={() => refreshDoctors(client)} />}
      {/* «Телефон для пациентов» — сам врач и руководитель (и после входа врача), регистратуре сервер ответит 403 */}
      {editsWork && <DoctorPatientPhone key={`phone-${d.id}`} doctorId={d.id} self={self} clinicPhone={clinicPhoneFor(d, me, self)} />}
    </>
  )
}

/** «Профиль на сайте» (V282): сам врач и руководитель, и после входа врача; регистратуре — нет. Страница /c/<код>/d/<id>. */
export function DoctorSiteEditor({ doctor: d, me }: { doctor: Doctor; me: Me }) {
  const { self, editsWork } = doctorRights(d, me)
  if (!editsWork) return null
  return <DoctorSiteProfile key={`site-${d.id}`} doctorId={d.id} self={self}
    pageUrl={me.clinic?.code && d.active !== false ? `/c/${me.clinic.code}/d/${d.id}` : null} />
}

/**
 * «Мой профиль» врача, шапка: «Вы — врач · стоматолог-терапевт · Стоматология «Тест»». Роль — как в «Ролях»,
 * специализация — из «Профиля на сайте» (тот же ключ кэша: поправили — шапка поменялась), клиника — из me.
 */
export function OwnDoctorHeader({ doctor: d, me }: { doctor: Doctor; me: Me }) {
  const site = useQuery({
    queryKey: ['doctor-site-profile', d.id],
    queryFn: () => unwrap(api.GET('/api/doctors/{id}/site-profile', { params: { path: { id: d.id } } })),
    retry: false,
  })
  const choice = choiceOf(d.active !== false, me.admin ? 'ADMIN' : me.reception ? 'RECEPTION' : null)
  const role = (ROLE_CHOICES.find(([c]) => c === choice) ?? ROLE_CHOICES[0]!)[1]
  const specialty = site.data?.specialty?.trim() || (d as Schemas['DoctorView']).specialty?.trim()
  const parts = [specialty, me.clinic?.brandName].filter(Boolean)
  return (
    <section className="own-doctor-head card-block" aria-label="Кто вы">
      {d.photoUrl ? <img src={d.photoUrl} alt="" /> : <DoctorArt doc={d} className="photo-empty" />}
      <div>
        <h2>{d.fullName}</h2>
        <p>Вы — <strong>{role.toLowerCase()}</strong>{parts.length > 0 && <> · {parts.join(' · ')}</>}</p>
        {!specialty && <p className="hint small">Специализацию пациенты увидят, когда заполните «Профиль на сайте» ниже.</p>}
      </div>
    </section>
  )
}

/** «Для пациентов» — форма: фото, имя, «Кратко». draft — руководитель заполняет за врача, который ещё не вошёл. */
function ProfileForm({ doctor: d, draft, onSaved, who }: { doctor: Doctor; draft: boolean; onSaved: () => void; who?: ReactNode }) {
  const [form, setForm] = useState({ fullName: d.fullName ?? '', about: d.about ?? '' })
  // Пусто — пациенты видят стандартный текст «О враче» (2026-12-08): он в поле серым, с пометкой. В базе его нет — меняется сам
  // вместе с профилем врача; начали писать — пациенты видят своё
  const std = useStandardAbout(d)
  const { dirty, commit } = useDirty(form)
  const [photoError, setPhotoError] = useState('')
  const save = useMutation<unknown, ApiError>({
    mutationFn: () => unwrap(api.PUT('/api/doctors/{id}/profile', { params: { path: { id: d.id } }, body: form })),
    onSuccess: () => {
      commit()
      onSaved()
    },
  })
  const photo = useMutation<unknown, ApiError | Error, File>({
    mutationFn: async (file) => {
      const body = new FormData()
      body.append('photo', await resizePhoto(file, 800, 0.85), 'photo.jpg')
      return upload(`/api/doctors/${d.id}/photo`, body)
    },
    onSuccess: onSaved,
    onError: (e) => setPhotoError(e instanceof ApiError ? e.fieldErrors.photo ?? e.message : 'Не получилось открыть фото — выберите другое'),
  })
  const removePhoto = useMutation<unknown, ApiError>({
    mutationFn: () => unwrap(api.DELETE('/api/doctors/{id}/photo', { params: { path: { id: d.id } } })),
    onSuccess: onSaved,
  })
  const pick = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    setPhotoError('')
    if (file) photo.mutate(file)
  }
  const set = (key: 'fullName' | 'about') => (e: { target: { value: string } }) => {
    save.reset()
    setForm({ ...form, [key]: e.target.value })
  }
  const submit = (e: FormEvent) => {
    e.preventDefault()
    save.mutate()
  }
  return (
    <>
      {draft && <p className="hint">Врач ещё не вошёл — можно заполнить черновик <HelpHint title="Черновик профиля">Чтобы пациенты не видели в боте пустую карточку. Войдёт — поправит сам.</HelpHint></p>}
      <div className="profile-photo">
        {d.photoUrl ? <img src={d.photoUrl} alt="Фото врача" /> : <DoctorArt doc={d} className="photo-empty" />}
        <div className="profile-photo-side">
          {who && <p className="profile-who">{who}</p>}
          {!d.photoUrl && <p className="profile-art-hint" role="note">Пока фото нет — на сайте клиники рисунок. Загрузите своё фото: с ним пациенты выбирают врача охотнее.</p>}
          <div className="actions">
            <label className="btn">
              {photo.isPending ? <><Spinner />Загружаем…</> : d.photoUrl ? 'Сменить фото' : 'Загрузить фото'}
              <input type="file" accept="image/*" className="sr-only" aria-label="Фото врача" disabled={photo.isPending} onChange={pick} />
            </label>
            {d.photoUrl && <button type="button" className="btn ghost" disabled={removePhoto.isPending} onClick={() => removePhoto.mutate()}>Удалить фото</button>}
          </div>
        </div>
      </div>
      {(photoError || removePhoto.error) && <p className="error" role="alert">{photoError || removePhoto.error?.message}</p>}
      <form className="form" aria-label="Данные врача" onSubmit={submit}>
        <label className="field"><span>Имя</span>
          <input value={form.fullName} required maxLength={100} onChange={set('fullName')} />
        </label>
        {!save.error && <NameNote name={form.fullName} saved={d.fullName} />}
        <label className="field"><span>Кратко о себе — видят пациенты в боте и на сайте</span>
          <textarea value={form.about} maxLength={300} rows={3} placeholder={std} onChange={set('about')} />
        </label>
        {!form.about.trim() && <p className="std-note" role="note"><span aria-hidden="true">✨</span> Пока пусто — пациенты видят стандартный текст из профиля врача. Напишите своё — покажем его</p>}
        <SaveBar dirty={dirty} saving={save.isPending} saved={save.isSuccess} savedText="Профиль врача сохранён" error={firstError(save.error)} />
      </form>
    </>
  )
}

/**
 * Стандартный «О враче» по-русски — из «Профиля на сайте» (тот же ключ кэша: поменяли возраст детей — текст поменялся). Профиль
 * не загрузился (регистратуре сервер его не отдаёт) — из того, что есть в списке врачей.
 */
function useStandardAbout(d: Doctor): string {
  const site = useQuery({
    queryKey: ['doctor-site-profile', d.id],
    queryFn: () => unwrap(api.GET('/api/doctors/{id}/site-profile', { params: { path: { id: d.id } } })),
    retry: false,
  })
  const v = d as Schemas['DoctorView']
  return defaultDoctorAbout(site.data ?? { specialty: v.specialty })
}

function StandardAbout({ doctor }: { doctor: Doctor }) {
  return <>{useStandardAbout(doctor)}</>
}

/** «Для пациентов» — только посмотреть: чужой вошедший врач ведёт свой профиль сам. */
function ProfileView({ doctor: d }: { doctor: Doctor }) {
  return (
    <div className="profile-view">
      <div className="profile-photo">
        {d.photoUrl ? <img src={d.photoUrl} alt="Фото врача" /> : <DoctorArt doc={d} className="photo-empty" />}
        <dl className="profile-facts">
          <dt>Имя</dt><dd>{d.fullName}</dd>
          <dt>Кратко о себе</dt><dd>{d.about?.trim() || <><StandardAbout doctor={d} /> <span className="hint">(стандартный текст)</span></>}</dd>
        </dl>
      </div>
      {!d.photoUrl && <p className="profile-art-hint" role="note">Пока фото нет — на сайте клиники рисунок. Фото врач загружает сам в «Мой профиль».</p>}
      <p className="hint">Ведёт сам врач <HelpHint title="Для пациентов">{SELF_PROFILE_HINT}</HelpHint></p>
    </div>
  )
}
