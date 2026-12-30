import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'

import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { SaveBar } from '../layout/SaveBar'
import { somText } from '../lib/time'
import { useDirty } from '../lib/unsaved'
import { Loading } from '../layout/Loading'
import { HelpHint } from '../help/HelpHint'
import { TariffForecast } from './TariffForecast'

type Tariffs = Schemas['Tariffs']
type Tariff = Schemas['TariffsTariff']
type Row = { code: string; name: string; who: string; maxDoctors: string; monthSom: string; yearSom: string }

const toRow = (t: Tariff): Row => ({
  code: t.code ?? '', name: t.name ?? '', who: t.who ?? '', maxDoctors: t.maxDoctors != null ? String(t.maxDoctors) : '',
  monthSom: String(t.monthSom), yearSom: String(t.yearSom),
})

/**
 * «Тарифы» — раздел «Настроек» платформы (до 2026-11-14 — своя вкладка; старый адрес #/platform/tariffs ведёт сюда):
 * владелец меняет цены, подписи и сколько врачей в тарифе. С 2026-11-25 Tish бесплатный: клиники цен не видят
 * («Тариф и оплата» стал «Пригласить коллег», на /join — «Бесплатно»), цены — учёт владельца. Последний тариф — без предела врачей. «За год» по умолчанию — 10 месяцев; можно поставить свою.
 */
export function TariffsBlock({ id }: { id?: string }) {
  const loaded = useQuery({ queryKey: ['tariffs'], queryFn: () => unwrap(api.GET('/api/platform/tariffs')) })
  if (loaded.isPending || !loaded.data) {
    return (
      <section id={id} className="card-block wide" aria-label="Тарифы">
        <h2>{TITLE}</h2>
        {loaded.isPending ? <Loading /> : <p className="error">Тарифы не загрузились — обновите страницу.</p>}
      </section>
    )
  }
  // Без key из цен: после «Сохранить» ответ с новыми ценами пересоздал бы форму — и пропало бы «Тарифы сохранены».
  // В форме и так ровно то, что сохранили.
  return <TariffsForm id={id} tariffs={loaded.data} />
}

const TITLE = (
  <>Тарифы<HelpHint title="Тарифы">Tish сейчас бесплатный: клиники цен не видят. Цены — для аналитики и учёта; уже оплаченные сроки не меняются.</HelpHint></>
)

function TariffsForm({ id, tariffs }: { id?: string; tariffs: Tariffs }) {
  const client = useQueryClient()
  const [rows, setRows] = useState<Row[]>((tariffs.tariffs ?? []).map(toRow))
  const [pilot, setPilot] = useState(String(tariffs.pilotMonths))
  const { dirty, commit } = useDirty({ rows, pilot })
  const save = useMutation<Tariffs, ApiError>({
    mutationFn: () => unwrap(api.PUT('/api/platform/tariffs', {
      body: {
        pilotMonths: Number(pilot) || 0,
        tariffs: rows.map((r, i) => ({
          code: r.code, name: r.name.trim(), who: r.who.trim(),
          maxDoctors: i === rows.length - 1 ? undefined : Number(r.maxDoctors),
          monthSom: Number(r.monthSom), yearSom: Number(r.yearSom),
        })),
      },
    })),
    onSuccess: (fresh) => {
      commit()
      client.setQueryData(['tariffs'], fresh)
      void client.invalidateQueries({ queryKey: ['clinic-plan'] })
    },
  })
  const set = (i: number, key: keyof Row, value: string) => {
    save.reset()
    setRows(rows.map((r, j) => {
      if (j !== i) return r
      const next = { ...r, [key]: value }
      // Год следует за месяцем (цена 10 месяцев), пока его не правили отдельно
      if (key === 'monthSom' && (r.yearSom === '' || Number(r.yearSom) === Number(r.monthSom) * 10)) next.yearSom = value ? String(Number(value) * 10) : ''
      return next
    }))
  }
  const submit = (e: FormEvent) => {
    e.preventDefault()
    save.mutate()
  }
  return (
    <>
    <form id={id} className="card-block wide tariffs-form" aria-label="Тарифы" onSubmit={submit}>
      <h2>{TITLE}</h2>
      {/* С 2026-11-25 Tish бесплатный (TISH_FREE на сервере): цены готовятся на будущее, сервер отдаёт их только владельцу */}
      <p className="tone-ok">Видите только вы: Tish сейчас бесплатный, клиники о тарифах не знают. Меняйте цены и смотрите ниже, что получится.</p>
      {rows.map((r, i) => {
        const last = i === rows.length - 1
        return (
          <fieldset key={r.code} className="tariff-row">
            <legend>{r.name || r.code}</legend>
            <label className="field"><span>Название</span>
              <input value={r.name} maxLength={40} required onChange={(e) => set(i, 'name', e.target.value)} /></label>
            <label className="field"><span>Для кого (подпись)</span>
              <input value={r.who} maxLength={80} onChange={(e) => set(i, 'who', e.target.value)} /></label>
            <div className="row">
              <label className="field"><span>До скольких врачей</span>
                {last ? <input value="без ограничения" disabled aria-label={`Врачей: ${r.name}`} />
                  : <input type="number" min={1} inputMode="numeric" required aria-label={`Врачей: ${r.name}`} value={r.maxDoctors}
                    onChange={(e) => set(i, 'maxDoctors', e.target.value)} />}
              </label>
              <label className="field"><span>В месяц, сом</span>
                <input type="number" min={1} inputMode="numeric" required aria-label={`В месяц: ${r.name}`} value={r.monthSom}
                  onChange={(e) => set(i, 'monthSom', e.target.value)} /></label>
              <label className="field"><span>За год, сом</span>
                <input type="number" min={1} inputMode="numeric" required aria-label={`За год: ${r.name}`} value={r.yearSom}
                  onChange={(e) => set(i, 'yearSom', e.target.value)} /></label>
            </div>
            {Number(r.monthSom) > 0 && Number(r.yearSom) > 0 && (
              <p className="hint small">За год выходит {somText(Number(r.yearSom))} — как {(Number(r.yearSom) / Number(r.monthSom)).toFixed(1).replace('.0', '')} мес.</p>
            )}
          </fieldset>
        )
      })}
      <label className="field"><span>Бесплатных месяцев новым клиникам (акция; 0 — без акции)</span>
        <input type="number" min={0} max={24} inputMode="numeric" value={pilot} onChange={(e) => { save.reset(); setPilot(e.target.value) }} /></label>
      <SaveBar dirty={dirty} saving={save.isPending} saved={save.isSuccess} label="Сохранить тарифы" savedText="Тарифы сохранены — видите их только вы"
        error={save.error && (Object.values(save.error.fieldErrors)[0] ?? save.error.message)} />
    </form>
      <TariffForecast tariffs={rows.map((r, i) => ({
        name: r.name, monthSom: Number(r.monthSom) || 0, maxDoctors: i === rows.length - 1 ? null : Number(r.maxDoctors) || 0,
      }))} />
    </>
  )
}
