import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import { api, unwrap, type ApiError, type Schemas } from '../api/client'
import { Loading } from '../layout/Loading'
import { MY_CLINICS_KEY, switchClinic } from '../layout/myClinics'
import { CITIES } from '../lib/clinicSearch'
import { Select } from '../layout/Select'
import { somText } from '../lib/time'
import '../switch.css'

type View = Schemas['ClinicBranchesView']
type Branch = Schemas['ClinicBranchesBranch']
type Row = Schemas['MyClinicsSummaryRow']

const BRANCHES_KEY = ['my-branches']

/** Клиники, которыми человек руководит, и можно ли открыть филиал (ADR 0021 бэкенда). */
const useBranches = () => useQuery({ queryKey: BRANCHES_KEY, queryFn: () => unwrap(api.GET('/api/me/clinics/branches')) })

/**
 * Руководителю в «Мои клиники»: сводка по всем его клиникам (если их несколько), «Открыть филиал» и «показывать пациентам
 * как филиалы». Кто нигде не руководит — не видит ничего.
 */
export function Branches({ doctor }: { doctor: boolean }) {
  const branches = useBranches()
  if (!branches.data?.clinics.length) return null
  const { clinics, canOpen } = branches.data
  return (
    <>
      {clinics.length > 1 && <Summary />}
      <div className="card-block">
        <h2>Филиалы</h2>
        {clinics.length > 1 ? <Links clinics={clinics} /> : (
          <p className="hint">Открываете вторую клинику? У филиала будут свои касса, склад, врачи и расписание, а вход у вас один. Прайс и часы работы скопируем отсюда.</p>
        )}
        {canOpen && <OpenBranch doctor={doctor} />}
      </div>
    </>
  )
}

/** «Все мои клиники»: приёмы и деньги рядом. Открыть подробности — перейти в клинику. */
function Summary() {
  const summary = useQuery({ queryKey: ['my-clinics-summary'], queryFn: () => unwrap(api.GET('/api/me/clinics/summary')) })
  if (summary.isPending) return <div className="card-block"><h2>Все мои клиники</h2><Loading /></div>
  if (summary.error) return <div className="card-block"><h2>Все мои клиники</h2><p className="error">{summary.error.message}</p></div>
  const rows = summary.data.clinics
  if (rows.length < 2) return null
  const total = (of: (r: Row) => number) => rows.reduce((sum, r) => sum + of(r), 0)
  const visits = (n: number, done: number) => (n === 0 ? '—' : `${done} из ${n}`)
  return (
    <div className="card-block">
      <h2>Все мои клиники</h2>
      <table className="table my-clinics-total">
        <thead><tr><th>Клиника</th><th>Принято сегодня</th><th>Касса сегодня</th><th>Касса за месяц</th><th>Должны пациенты</th></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.clinicId}>
              <th scope="row">{r.clinicName}</th>
              <td data-label="Принято сегодня">{visits(r.visits, r.done)}</td>
              <td data-label="Касса сегодня">{somText(r.todaySom)}</td>
              <td data-label="Касса за месяц">{somText(r.monthSom)}</td>
              <td data-label="Должны пациенты">{r.debtSom > 0 ? somText(r.debtSom) : '—'}</td>
            </tr>
          ))}
          <tr className="my-clinics-sum">
            <th scope="row">Всего</th>
            <td data-label="Принято сегодня">{visits(total((r) => r.visits), total((r) => r.done))}</td>
            <td data-label="Касса сегодня">{somText(total((r) => r.todaySom))}</td>
            <td data-label="Касса за месяц">{somText(total((r) => r.monthSom))}</td>
            <td data-label="Должны пациенты">{total((r) => r.debtSom) > 0 ? somText(total((r) => r.debtSom)) : '—'}</td>
          </tr>
        </tbody>
      </table>
    </div>
  )
}

/**
 * Какие клиники показать пациенту как филиалы. Две клиники — один переключатель; больше — отметить каждую (одну отметить
 * нельзя: филиалов бывает не меньше двух — ждём вторую и только тогда сохраняем).
 */
function Links({ clinics }: { clinics: Branch[] }) {
  const client = useQueryClient()
  const [picked, setPicked] = useState<number[] | null>(null)
  const save = useMutation<View, ApiError, number[]>({
    mutationFn: (clinicIds) => unwrap(api.PUT('/api/me/clinics/branches', { body: { clinicIds } })),
    onSuccess: (data) => { client.setQueryData(BRANCHES_KEY, data); setPicked(null) },
  })
  const on = picked ?? clinics.filter((c) => c.branch).map((c) => c.clinicId)
  const change = (ids: number[]) => { setPicked(ids); if (ids.length !== 1) save.mutate(ids) }
  const hint = 'На вашем сайте и в приложении пациента появится выбор: в какой филиал записаться.'
  return (
    <>
      {clinics.length === 2 ? (
        <label className="toggle-row">
          <span className="toggle-row-text"><strong>Показывать пациентам как филиалы</strong><span className="hint">{hint}</span></span>
          <input type="checkbox" role="switch" className="switch" aria-label="Показывать пациентам как филиалы" checked={on.length > 1} disabled={save.isPending}
            onChange={(e) => change(e.target.checked ? clinics.map((c) => c.clinicId) : [])} />
        </label>
      ) : (
        <fieldset className="my-branches">
          <legend>Показывать пациентам как филиалы</legend>
          <p className="hint">{hint}</p>
          {clinics.map((c) => (
            <label key={c.clinicId} className="check">
              <input type="checkbox" checked={on.includes(c.clinicId)} disabled={save.isPending}
                onChange={(e) => change(e.target.checked ? [...on, c.clinicId] : on.filter((id) => id !== c.clinicId))} /> {c.clinicName}
            </label>
          ))}
          {on.length === 1 && <p className="hint" role="status">Отметьте ещё одну клинику.</p>}
        </fieldset>
      )}
      {save.error && <p className="error" role="alert">{save.error.message}</p>}
    </>
  )
}

/** «＋ Открыть филиал»: название, город, адрес — остальное скопируется из этой клиники. */
function OpenBranch({ doctor }: { doctor: boolean }) {
  const client = useQueryClient()
  const [shown, setShown] = useState(false)
  const [name, setName] = useState('')
  const [city, setCity] = useState('')
  const [address, setAddress] = useState('')
  const [works, setWorks] = useState(false)
  const open = useMutation<Branch, ApiError>({
    mutationFn: () => unwrap(api.POST('/api/me/clinics/branches', { body: { name, city: city || undefined, address: address || undefined, doctor: works } })),
    onSuccess: () => {
      setShown(false)
      for (const key of [MY_CLINICS_KEY, BRANCHES_KEY, ['my-clinics-summary']]) void client.invalidateQueries({ queryKey: key })
    },
  })
  const go = useMutation<void, ApiError, number>({ mutationFn: (id) => switchClinic(id) })
  const errors = open.error?.fieldErrors ?? {}
  if (open.isSuccess && !shown) {
    return (
      <div className="my-clinics-offer" role="status">
        <p><strong>Филиал «{open.data.clinicName}» открыт.</strong> Вы в нём руководитель. Дальше — перейдите в него и пригласите врачей и регистратуру: «Настройки → Персонал».</p>
        <div className="actions">
          <button type="button" className="btn primary" disabled={go.isPending} onClick={() => go.mutate(open.data.clinicId)}>Перейти в филиал</button>
        </div>
        {go.error && <p className="error" role="alert">{go.error.message}</p>}
      </div>
    )
  }
  if (!shown) return <div className="actions"><button type="button" className="btn" onClick={() => setShown(true)}>＋ Открыть филиал</button></div>
  return (
    <form className="form my-branch-form" aria-label="Открыть филиал" onSubmit={(e) => { e.preventDefault(); open.mutate() }}>
      <label className="field"><span>Название филиала</span>
        <input value={name} required maxLength={100} autoFocus placeholder="Например: Улыбка — Джал" onChange={(e) => setName(e.target.value)} /></label>
      {errors.name && <p className="error" role="alert">{errors.name}</p>}
      <label className="field"><span>Город</span>
        <Select value={city} onChange={(e) => setCity(e.target.value)}>
          <option value="">Выберите город</option>
          {CITIES.map((x) => <option key={x} value={x}>{x}</option>)}
        </Select></label>
      <label className="field"><span>Адрес</span>
        <input value={address} maxLength={200} placeholder="Улица и дом" autoComplete="off" onChange={(e) => setAddress(e.target.value)} /></label>
      {errors.address && <p className="error" role="alert">{errors.address}</p>}
      {doctor && <label className="check"><input type="checkbox" checked={works} onChange={(e) => setWorks(e.target.checked)} /> Я тоже буду вести там приём</label>}
      <p className="hint">Прайс, часы, телефоны и тексты сайта скопируем из этой клиники — потом поменяете. Пациенты, касса и склад у филиала свои, с нуля.</p>
      {open.error && Object.keys(errors).length === 0 && <p className="error" role="alert">{open.error.message}</p>}
      <div className="actions">
        <button type="submit" className="btn primary" disabled={open.isPending || !name.trim()}>{open.isPending ? 'Открываем…' : 'Открыть филиал'}</button>
        <button type="button" className="btn ghost" onClick={() => setShown(false)}>Отмена</button>
      </div>
    </form>
  )
}
