import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { CHANNEL_LABELS } from '../lib/channels'
import { datesText } from '../lib/compare'
import { plural } from '../lib/plural'
import { haptic } from '../lib/telegram'
import { somText } from '../lib/time'
import { Loading } from '../layout/Loading'
import '../switch.css'
import './tishEffect.css'

type Period = Schemas['TishEffectControllerView']['period']
type Effect = Schemas['TishEffectsEffect']

const PERIODS: { value: Period; label: string; text: string }[] = [
  { value: 'MONTH', label: 'За месяц', text: 'за месяц' },
  { value: 'QUARTER', label: 'За 3 месяца', text: 'за 3 месяца' },
  { value: 'ALL', label: 'С начала', text: 'с начала работы' },
]

const patients = (n: number) => `${n} ${plural(n, 'пациент', 'пациента', 'пациентов')}`

/** Итог — округлённо («~37 000 сом»): это оценка по правилам, а не касса. */
function approx(som: number): string {
  if (som >= 1_000_000) return `~${String(Math.round(som / 100_000) / 10).replace('.', ',')} млн сом`
  return `~${somText(som >= 10_000 ? Math.round(som / 1000) * 1000 : som)}`
}

/**
 * «Tish принёс» — сверху «Кассы → Аналитики» (бэкенд /api/tish-effect, 2026-12-05). Почему здесь, а не новой вкладкой «Кассы»:
 * руководитель уже смотрит в «Аналитике», сколько клиника заработала, — рядом и ответ «а что дала программа»; вкладок у «Кассы»
 * и так девять. Одна крупная цифра и из чего она сложилась — три категории без двойного счёта (старшинство: новые → вернули →
 * долги), под каждым числом — правило словами. Неявки, самозапись и этапы плана — «для сведения», в итог не входят. Внизу —
 * «Показывать нашу клинику в результатах Tish» (по умолчанию выключено). Только руководителю: в ответе выручка клиники.
 */
export function TishEffect() {
  const [period, setPeriod] = useState<Period>('QUARTER')
  const data = useQuery({
    queryKey: ['tish-effect', period],
    queryFn: () => unwrap(api.GET('/api/tish-effect', { params: { query: { period } } })),
    retry: false,
  })
  const r = data.data
  const text = PERIODS.find((p) => p.value === period)!.text
  return (
    <section className="card-block chart tish-effect" aria-label="Tish принёс">
      <div className="tish-effect-head">
        <h2>Tish принёс</h2>
        <div className="segments" role="group" aria-label="Период «Tish принёс»">
          {PERIODS.map((p) => (
            <button key={p.value} type="button" aria-pressed={period === p.value} onClick={() => setPeriod(p.value)}>{p.label}</button>
          ))}
        </div>
      </div>
      {data.isPending ? <Loading /> : data.error ? <p className="error">{data.error.message}</p> : r && (
        <>
          <p className="tish-big" aria-label="Итог">
            <b className="num">{approx(r.effect.totalSom)}</b>
            <span>{text} · {datesText({ from: r.from, to: r.to })}</span>
          </p>
          <ul className="tish-effect-parts" aria-label="Из чего сложилось">
            <Part title="Новые пациенты через Tish" som={r.effect.newPatients.revenueSom} n={r.effect.newPatients.patients}
              note={channelsText(r.effect)}
              rule="Первый приём в клинике — в этом периоде, а записался сам: бот, Mini App, сайт, каталог, ссылки с меткой, чат WhatsApp. Деньги — оплачено за их приёмы." />
            <Part title="Вернули «Позвать снова»" som={r.effect.returned.revenueSom} n={r.effect.returned.patients}
              note={r.effect.returned.invited > 0 ? `позвали ${r.effect.returned.invited}${r.effect.returned.autoInvited > 0 ? `, из них Tish сам — ${r.effect.returned.autoInvited}` : ''}` : undefined}
              rule="Записались не позже 30 дней после приглашения Tish (вашего или автоматического). Деньги — оплачено за эти записи." />
            <Part title="Долги после напоминания" som={r.effect.debts.collectedSom} n={r.effect.debts.patients}
              rule="Заплатили не позже 14 дней после «Напомнить о долге» из Tish — за приём, который был до напоминания. Оплата с аванса не в счёт." />
          </ul>
          <Facts e={r.effect} />
          <details className="tish-effect-how">
            <summary>Как считаем</summary>
            <p>Итог — сумма трёх категорий выше. Каждый пациент — только в одной, по старшинству: новый через Tish → вернули
              «Позвать снова» → долг после напоминания. Новый пациент, которого потом позвали, — только в «новых»; вернувшийся, который
              заодно доплатил долг, — только в «вернули».</p>
            <p>Не входят в итог: этапы плана, сделанные после отправки плана (это та же выручка приёмов), неявки и самозапись (проценты,
              а не деньги). Записанные по телефону регистратурой новыми «через Tish» не считаются. Числа округлены, считает сервер; имён
              пациентов здесь нет.</p>
          </details>
          <SharingToggle />
        </>
      )}
    </section>
  )
}

function Part({ title, som, n, note, rule }: { title: string; som: number; n: number; note?: string; rule: string }) {
  return (
    <li className="tish-effect-part">
      <span className="tish-effect-part-title">{title}</span>
      <b className="num">{somText(som)}</b>
      <span className="tish-effect-part-n">{patients(n)}{note ? ` · ${note}` : ''}</span>
      <span className="hint small">{rule}</span>
    </li>
  )
}

function channelsText(e: Effect): string | undefined {
  const top = e.newPatients.channels.filter((c) => c.newPatients > 0).slice(0, 3)
  return top.length ? top.map((c) => `${CHANNEL_LABELS[c.channel]} ${c.newPatients}`).join(', ') : undefined
}

/** Для сведения: неявки с напоминанием и без, самозапись, этапы плана после отправки — в итог не входят. */
function Facts({ e }: { e: Effect }) {
  const n = e.noShows
  const items: { label: string; value: string; rule: string }[] = []
  if (n.remindedPercent != null && n.notRemindedPercent != null) {
    items.push({
      label: 'Неявки',
      value: `${n.remindedPercent}% с напоминанием · ${n.notRemindedPercent}% без`,
      rule: n.reductionPoints != null
        ? (n.reductionPoints > 0 ? `С напоминанием Tish неявок меньше на ${n.reductionPoints} п. п.` : 'Разницы пока нет')
          + ` (приёмов: ${n.reminded} с напоминанием, ${n.notReminded} без).`
        : 'Сравним, когда в каждой группе будет хотя бы 20 приёмов.',
    })
  } else if (n.remindedPercent != null) {
    items.push({ label: 'Неявки', value: `${n.remindedPercent}% с напоминанием`, rule: `Напоминание Tish было у всех ${n.reminded} приёмов.` })
  }
  if (e.selfBooking.percent != null) {
    items.push({ label: 'Сами записались', value: `${e.selfBooking.percent}%`,
      rule: `${e.selfBooking.selfBooked} из ${e.selfBooking.appointments} приёмов — пациент записался сам: бот, Mini App, сайт.` })
  }
  if (e.planStages.stages > 0) {
    items.push({ label: 'Этапы плана после отправки', value: `${e.planStages.stages} · ${somText(e.planStages.som)}`,
      rule: 'Этап был в плане, который отправили пациенту через Tish, и сделан после отправки.' })
  }
  if (!items.length) return null
  return (
    <div className="tish-effect-facts">
      <h3>Для сведения — в итог не входит</h3>
      <ul>
        {items.map((i) => (
          <li key={i.label}><span>{i.label}</span> <b className="num">{i.value}</b><span className="hint small">{i.rule}</span></li>
        ))}
      </ul>
    </div>
  )
}

/** «Показывать нашу клинику в результатах Tish» — по умолчанию выключено; без него клиника в общих числах tish.kg без имени. */
function SharingToggle() {
  const client = useQueryClient()
  const sharing = useQuery({
    queryKey: ['results-sharing'],
    queryFn: () => unwrap(api.GET('/api/clinic/results-sharing')),
    retry: false,
  })
  const save = useMutation<Schemas['ResultsSharingControllerSharing'], ApiError, boolean>({
    mutationFn: (shown) => unwrap(api.PUT('/api/clinic/results-sharing', { body: { shown } })),
    onSuccess: (v) => {
      haptic('success')
      client.setQueryData(['results-sharing'], v)
    },
    onError: () => haptic('error'),
  })
  if (!sharing.data) return null
  return (
    <>
      <label className="toggle-row tish-effect-share">
        <span className="toggle-row-text">
          <strong>Показывать нашу клинику в результатах Tish</strong>
          <span className="hint">На сайте tish.kg в «Результатах клиник» рядом с названием — сколько пациентов вернули, сколько
            записываются сами и насколько меньше неявок (без выручки и без пациентов). Выключено — клиника только в общих числах, без названия.</span>
        </span>
        <input type="checkbox" role="switch" className="switch" checked={sharing.data.shown} disabled={save.isPending}
          aria-label="Показывать нашу клинику в результатах Tish" onChange={(e) => save.mutate(e.target.checked)} />
      </label>
      {save.error && <p className="error" role="alert">{save.error.message}</p>}
    </>
  )
}
