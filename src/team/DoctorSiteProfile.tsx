import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { Loading } from '../layout/Loading'
import { SaveBar } from '../layout/SaveBar'
import { Select } from '../layout/Select'
import { CHILDREN_FROM, METHOD_SUGGESTIONS } from '../lib/clinicSite'
import { useDirty } from '../lib/unsaved'

type Profile = Schemas['DoctorProfile']

const MAX_METHODS = 12

const LANGUAGES: [string, string][] = [['ru', 'Русский'], ['ky', 'Кыргызча'], ['en', 'English'], ['uz', 'Oʻzbekcha'], ['kk', 'Қазақша'], ['tr', 'Türkçe']]

/**
 * «Профиль на сайте» в карточке врача (V282 бэкенда): специализация, с какого года работает (опыт на странице считается
 * сам), языки приёма, образование и сертификаты. Видно пациентам на странице врача /c/<код>/d/<id> и у врачей на
 * странице клиники; «Кыргызча» — фильтр в каталоге. С V291 — «Принимает детей с …» (фильтр «Детский врач») и методики тегами. Ведут сам врач и руководитель (сервер проверяет то же).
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
    // V291: возраст детей ('' — не указано) и методики тегами
    childrenFrom: saved.childrenFrom != null ? String(saved.childrenFrom) : '', methods: saved.methods ?? [],
  })
  const [method, setMethod] = useState('')
  const { dirty, commit } = useDirty(form)
  const year = new Date().getFullYear()
  const save = useMutation<Profile, ApiError>({
    mutationFn: () => unwrap(api.PUT('/api/doctors/{id}/site-profile', {
      params: { path: { id: doctorId } },
      body: { specialty: form.specialty, careerStartYear: form.careerStartYear ? Number(form.careerStartYear) : undefined,
        languages: form.languages, education: form.education,
        childrenFrom: form.childrenFrom === '' ? undefined : Number(form.childrenFrom), methods: form.methods },
    })),
    onSuccess: (p) => {
      commit()
      client.setQueryData(['doctor-site-profile', doctorId], p)
      // Специализация и языки — и в списке врачей (me.doctors): «Мой профиль» и «Персонал» показывают новое сразу
      void client.invalidateQueries({ queryKey: ['me'] })
    },
  })
  const set = (patch: Partial<typeof form>) => {
    save.reset()
    setForm({ ...form, ...patch })
  }
  const toggle = (code: string) => set({ languages: form.languages.includes(code) ? form.languages.filter((l) => l !== code)
    : LANGUAGES.map(([c]) => c).filter((c) => c === code || form.languages.includes(c)) })
  const errors = save.error?.fieldErrors ?? {}
  const addMethod = (tag: string) => {
    const t = tag.trim().replace(/\s+/g, ' ')
    if (t && !form.methods.some((m) => m.toLowerCase() === t.toLowerCase()) && form.methods.length < MAX_METHODS) set({ methods: [...form.methods, t] })
    setMethod('')
  }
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
      <label className="field"><span>Принимает детей</span>
        <Select aria-label="Принимает детей" value={form.childrenFrom} onChange={(e) => set({ childrenFrom: e.target.value })}>
          <option value="">Не указано</option>
          {CHILDREN_FROM.map((c) => <option key={c.value} value={String(c.value)}>{c.ru}</option>)}
        </Select>
        <span className="hint small">На сайте — «👶 Дети с 3 лет»; по этому полю работает фильтр «Детский врач» в каталоге.</span>
        {errors.childrenFrom && <span className="error">{errors.childrenFrom}</span>}
      </label>
      <fieldset className="field">
        <legend>Методики</legend>
        {form.methods.length > 0 && (
          <ul className="method-tags" aria-label="Выбранные методики">
            {form.methods.map((m) => (
              <li key={m}><span>{m}</span>
                <button type="button" className="link" aria-label={`Убрать «${m}»`} onClick={() => set({ methods: form.methods.filter((x) => x !== m) })}>×</button></li>
            ))}
          </ul>
        )}
        <div className="method-pick">
          {METHOD_SUGGESTIONS.filter((m) => !form.methods.includes(m)).map((m) => (
            <button key={m} type="button" className="chip" disabled={form.methods.length >= MAX_METHODS} onClick={() => addMethod(m)}>+ {m}</button>
          ))}
        </div>
        <div className="method-own">
          <input aria-label="Своя методика" value={method} maxLength={40} placeholder="Своя: например, «Виниры E.max»"
            onChange={(e) => setMethod(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addMethod(method) } }} />
          <button type="button" className="btn" disabled={!method.trim() || form.methods.length >= MAX_METHODS} onClick={() => addMethod(method)}>Добавить</button>
        </div>
        <span className="hint small">Видят пациенты в карточке врача на странице клиники и на вашей странице. До {MAX_METHODS}.</span>
        {errors.methods && <span className="error">{errors.methods}</span>}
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
