import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { Loading } from '../layout/Loading'
import { SaveBar } from '../layout/SaveBar'
import { useDirty } from '../lib/unsaved'

type Profile = Schemas['DoctorProfile']

const LANGUAGES: [string, string][] = [['ru', 'Русский'], ['ky', 'Кыргызча'], ['en', 'English']]

/**
 * «Профиль на сайте» в карточке врача (V282 бэкенда): специализация, с какого года работает (опыт на странице считается
 * сам), языки приёма, образование и сертификаты. Видно пациентам на странице врача /c/<код>/d/<id> и у врачей на
 * странице клиники; «Кыргызча» — фильтр в каталоге. Ведут сам врач и руководитель (сервер проверяет то же).
 */
export function DoctorSiteProfile({ doctorId, self, pageUrl }: { doctorId: number; self: boolean; pageUrl?: string | null }) {
  const profile = useQuery({
    queryKey: ['doctor-site-profile', doctorId],
    queryFn: () => unwrap(api.GET('/api/doctors/{id}/site-profile', { params: { path: { id: doctorId } } })),
    retry: false,
  })
  if (profile.isPending) return <Loading />
  if (profile.error) return <p className="error">{profile.error.message}</p>
  return <ProfileForm key={doctorId} doctorId={doctorId} self={self} saved={profile.data} pageUrl={pageUrl} />
}

function ProfileForm({ doctorId, self, saved, pageUrl }: { doctorId: number; self: boolean; saved: Profile; pageUrl?: string | null }) {
  const client = useQueryClient()
  const [form, setForm] = useState({
    specialty: saved.specialty ?? '', careerStartYear: saved.careerStartYear ? String(saved.careerStartYear) : '',
    languages: saved.languages, education: saved.education ?? '',
  })
  const { dirty, commit } = useDirty(form)
  const year = new Date().getFullYear()
  const save = useMutation<Profile, ApiError>({
    mutationFn: () => unwrap(api.PUT('/api/doctors/{id}/site-profile', {
      params: { path: { id: doctorId } },
      body: { specialty: form.specialty, careerStartYear: form.careerStartYear ? Number(form.careerStartYear) : undefined,
        languages: form.languages, education: form.education },
    })),
    onSuccess: (p) => {
      commit()
      client.setQueryData(['doctor-site-profile', doctorId], p)
    },
  })
  const set = (patch: Partial<typeof form>) => {
    save.reset()
    setForm({ ...form, ...patch })
  }
  const toggle = (code: string) => set({ languages: form.languages.includes(code) ? form.languages.filter((l) => l !== code)
    : LANGUAGES.map(([c]) => c).filter((c) => c === code || form.languages.includes(c)) })
  const errors = save.error?.fieldErrors ?? {}
  return (
    <form className="form doctor-site-profile" aria-label="Профиль на сайте" onSubmit={(e) => { e.preventDefault(); save.mutate() }}>
      <p className="hint small">
        {self ? 'Видят пациенты на вашей странице в Tish и на странице клиники.' : 'Видят пациенты на странице врача в Tish и на странице клиники.'}
        {pageUrl && <> <a href={pageUrl} target="_blank" rel="noopener noreferrer">Открыть страницу ›</a></>}
      </p>
      <label className="field"><span>Специализация</span>
        <input value={form.specialty} maxLength={100} placeholder="Например: стоматолог-терапевт" onChange={(e) => set({ specialty: e.target.value })} />
        {errors.specialty && <span className="error">{errors.specialty}</span>}
      </label>
      <label className="field"><span>Работает врачом с какого года</span>
        <input inputMode="numeric" value={form.careerStartYear} maxLength={4} placeholder={String(year - 10)}
          onChange={(e) => set({ careerStartYear: e.target.value.replace(/\D/g, '') })} />
        {form.careerStartYear.length === 4 && Number(form.careerStartYear) <= year && (
          <span className="hint small">На сайте: опыт {year - Number(form.careerStartYear)} {yearsWord(year - Number(form.careerStartYear))}</span>
        )}
        {errors.careerStartYear && <span className="error">{errors.careerStartYear}</span>}
      </label>
      <fieldset className="field">
        <legend>Языки приёма</legend>
        <div className="check-row">
          {LANGUAGES.map(([code, label]) => (
            <label key={code} className="check"><input type="checkbox" checked={form.languages.includes(code)} onChange={() => toggle(code)} /> {label}</label>
          ))}
        </div>
        <span className="hint small">«Кыргызча» — пациенты найдут вас фильтром в каталоге клиник.</span>
      </fieldset>
      <label className="field"><span>Образование, курсы, сертификаты</span>
        <textarea rows={4} maxLength={2000} value={form.education} placeholder={'КГМА, стоматологический факультет, 2012\nКурс по эндодонтии, 2020'}
          onChange={(e) => set({ education: e.target.value })} />
        <span className="hint small">По строке на пункт.</span>
      </label>
      <SaveBar dirty={dirty} saving={save.isPending} saved={save.isSuccess} savedText="Профиль на сайте сохранён" label="Сохранить профиль"
        error={save.error && !Object.keys(errors).length ? save.error.message : null} />
    </form>
  )
}

function yearsWord(n: number): string {
  const mod100 = n % 100
  const mod10 = n % 10
  if (mod100 >= 11 && mod100 <= 14) return 'лет'
  return mod10 === 1 ? 'год' : mod10 >= 2 && mod10 <= 4 ? 'года' : 'лет'
}
