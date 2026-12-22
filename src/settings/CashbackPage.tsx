import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { Loading } from '../layout/Loading'
import { Select } from '../layout/Select'
import { useMe } from '../api/me'
import { SubHeader } from './SubHeader'
import { WelcomeSign } from './WelcomeSign'
import { SERVICE_GROUPS, type ServiceGroup } from '../clinic/services'
import { bonusRuleText, rulesInForce } from '../lib/bonusRule'

type Settings = Schemas['CashbackSettings']
type GroupRule = Schemas['CashbackGroupRule']

const KEY = ['cashback-settings']

const EARN = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]

const SPEND = [10, 20, 30, 50, 100]

/** «Сгорают через»: 0 — не сгорают (по умолчанию, бэкенд V308). */
const EXPIRE = [0, 3, 6, 12, 24]

/** Приветственные бонусы за подписку на бота по QR (бэкенд V309), по умолчанию 200. */
const WELCOME = [100, 200, 300, 500]

/**
 * «Настройки → Привлечение пациентов → Бонусы» (бэклог 2026-11-30, п. 11, бэкенд `/api/clinic/cashback`, V288): кешбэк
 * клиники. Включает и меняет руководитель (сервер: 403 остальным); сохраняется сразу. Сколько начислить и списать, считает
 * сервер при оплате.
 */
export function CashbackPage({ onBack }: { onBack: () => void }) {
  const client = useQueryClient()
  const current = useQuery<Settings, ApiError>({ queryKey: KEY, queryFn: () => unwrap(api.GET('/api/clinic/cashback')) })
  const save = useMutation<Settings, ApiError, Settings>({
    mutationFn: (body) => unwrap(api.PUT('/api/clinic/cashback', { body })),
    onSuccess: (now) => client.setQueryData(KEY, now),
  })
  const value = save.isPending ? save.variables : current.data
  const change = (patch: Partial<Settings>) => value && save.mutate({ ...value, ...patch })
  const off = save.isPending || !value?.enabled
  const example = value ? Math.floor((10000 * value.earnPercent) / 100) : 0
  const me = useMe()
  const clinic = useQuery({ queryKey: ['clinic'], queryFn: () => unwrap(api.GET('/api/clinic')) })
  const [sign, setSign] = useState(false)
  const welcomeSom = value?.welcomeSom ?? 200
  const clinicName = me.data?.clinic?.brandName || me.data?.clinic?.name || ''
  return (
    <section className="schedule-main">
      <SubHeader title="Бонусы пациентам" onBack={onBack} />
      {current.isPending ? <Loading />
        : current.error ? <p className="error">{current.error.message}</p>
          : value && (
            <section className="card-block form" aria-label="Бонусы пациентам">
              <p className="hint">
                Кешбэк вашей клиники: с каждой оплаченной суммы приёма пациенту начисляются бонусы, 1 бонус = 1 сом скидки на
                следующий приём у вас. Начисляются сами при оплате в кассе, списываются кнопкой «🎁 Списать бонусы» в оплате.
              </p>
              <label className="check">
                <input type="checkbox" checked={value.enabled} disabled={save.isPending} onChange={(e) => change({ enabled: e.target.checked })} />
                <span><strong>Начислять бонусы пациентам</strong><span className="hint"> — пациент видит их в Telegram, в «Моей улыбке».</span></span>
              </label>
              <label>
                Начислять с оплаты
                <Select aria-label="Начислять с оплаты" value={value.earnPercent} disabled={off}
                  onChange={(e) => change({ earnPercent: Number(e.target.value) })}>
                  {EARN.map((n) => <option key={n} value={n}>{n} %</option>)}
                </Select>
              </label>
              <label>
                Списывать — до
                <Select aria-label="Списывать до" value={value.spendPercent} disabled={off}
                  onChange={(e) => change({ spendPercent: Number(e.target.value) })}>
                  {[...new Set([...SPEND, value.spendPercent])].sort((a, b) => a - b).map((n) => <option key={n} value={n}>{n} % счёта</option>)}
                </Select>
              </label>
              <label className="check">
                <input type="checkbox" checked={value.requireScan ?? false} disabled={off}
                  onChange={(e) => change({ requireScan: e.target.checked })} />
                <span>Списывать только по QR<span className="hint"> — пациент открывает карту бонусов в приложении, администратор сканирует её; после этого 30 минут можно списывать</span></span>
              </label>
              <label>
                Бонусы сгорают
                <Select aria-label="Бонусы сгорают" value={value.expireMonths ?? 0} disabled={off}
                  onChange={(e) => change({ expireMonths: Number(e.target.value) })}>
                  {[...new Set([...EXPIRE, value.expireMonths ?? 0])].sort((a, b) => a - b).map((n) => (
                    <option key={n} value={n}>{n === 0 ? 'Не сгорают' : `Через ${n} мес. после начисления`}</option>
                  ))}
                </Select>
              </label>
              <label className="check">
                <input type="checkbox" checked={value.expireRemind ?? false} disabled={off || !value.expireMonths}
                  onChange={(e) => change({ expireRemind: e.target.checked })} />
                <span>Напоминать пациенту в боте за 14 дней до сгорания<span className="hint"> — «⏳ 300 бонусов сгорят 15.03 — спишите при визите».</span></span>
              </label>
              <p className="hint small" role="note">
                Например: оплатили 10 000 сом — пациенту {example} бонусов. Сняли или изменили оплату — бонусы пересчитаются сами.
                Бонусы — только вашей клиники: в других клиниках Tish их не потратить.
              </p>
              <p className="hint small">
                Скидки и бонусы не суммируются: со скидкой (и при оплате бонусами) бонусы с этой оплаты не начисляются.
                Особый процент, например ВИП — 10&nbsp;%, — <a href="#/settings/patients/tags">в метках пациентов ›</a>
              </p>
              <GroupRules value={value} disabled={off} onChange={(groupRules) => change({ groupRules })} />
              <fieldset className="cashback-welcome">
                <legend>Приветственные бонусы за подписку</legend>
                <label className="check">
                  <input type="checkbox" checked={value.welcomeEnabled ?? false} disabled={off}
                    onChange={(e) => change({ welcomeEnabled: e.target.checked })} />
                  <span><strong>Начислять за подписку на бота по QR на ресепшн</strong><span className="hint"> — пациент сканирует табличку у стойки,
                    открывает бота клиники, и бот присылает бонусы. Один раз на пациента и номер телефона; только тем, у кого
                    есть визит или запись в вашей клинике; сотрудникам — нет.</span></span>
                </label>
                <label>
                  Сколько бонусов
                  <Select aria-label="Приветственных бонусов" value={welcomeSom} disabled={off || !value.welcomeEnabled}
                    onChange={(e) => change({ welcomeSom: Number(e.target.value) })}>
                    {[...new Set([...WELCOME, welcomeSom])].sort((a, b) => a - b).map((n) => <option key={n} value={n}>{n} сом</option>)}
                  </Select>
                </label>
                {clinic.data?.code && (
                  <button type="button" className="btn" onClick={() => setSign(true)}>🖨 Распечатать табличку A5 для стойки</button>
                )}
              </fieldset>
              {save.error && <p className="error" role="alert">{Object.values(save.error.fieldErrors)[0] ?? save.error.message}</p>}
            </section>
          )}
      {sign && clinic.data?.code && (
        <WelcomeSign clinicName={clinicName} clinicCode={clinic.data.code} som={welcomeSom} onClose={() => setSign(false)} />
      )}
    </section>
  )
}

/** «Как все» в выборе раздела: правила нет — общий процент. */
const SAME = 'same'

/**
 * «Разделы прайса» (V334 бэкенда): для раздела — «без бонусов» или свой процент, меньше общего. Разделы — те же, что в
 * «Услуги и цены». Ниже — как правило увидит пациент (карта бонусов, бот), теми же словами.
 */
function GroupRules({ value, disabled, onChange }: { value: Settings; disabled: boolean; onChange: (rules: GroupRule[]) => void }) {
  const rules = rulesInForce(value.earnPercent, value.groupRules)
  const percentOf = (group: ServiceGroup) => rules.find((r) => r.group === group)?.earnPercent
  const set = (group: ServiceGroup, choice: string) => {
    const rest = rules.filter((r) => r.group !== group)
    onChange(choice === SAME ? rest : [...rest, { group, earnPercent: Number(choice) }])
  }
  const lower = Array.from({ length: value.earnPercent - 1 }, (_, i) => i + 1)
  return (
    <fieldset className="cashback-groups">
      <legend>Разделы прайса</legend>
      <p className="hint">Зачем: где большая доля техника и материалов — коронки, импланты, протезы — бонусы можно не давать или давать меньше.
        Оплата приёма делится между услугами по их стоимости, к каждой части — процент её раздела.</p>
      <ul className="cashback-groups-list">
        {SERVICE_GROUPS.map(([group, label]) => {
          const p = percentOf(group)
          return (
            <li key={group} className={p != null ? 'is-custom' : undefined}>
              <span className="cashback-group-name">{label}</span>
              <Select aria-label={`Бонусы за раздел «${label}»`} value={p == null ? SAME : String(p)} disabled={disabled}
                onChange={(e) => set(group, e.target.value)}>
                <option value={SAME}>Как все — {value.earnPercent} %</option>
                <option value="0">Без бонусов</option>
                {lower.map((n) => <option key={n} value={String(n)}>Свои {n} %</option>)}
              </Select>
            </li>
          )
        })}
      </ul>
      <p className="hint small" aria-label="Как видит пациент">Пациент видит: «{bonusRuleText(value.earnPercent, rules)}». Уже оплаченные приёмы не пересчитываются.</p>
    </fieldset>
  )
}
