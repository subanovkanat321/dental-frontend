import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { openLink } from '../lib/telegram'
import { whatsappUrl } from '../lib/texts'
import { dayMonth, remindedText } from '../lib/debt'
import { somText } from '../lib/time'
import { CalmRow } from '../patients/CalmList'
import { ContactMenu } from '../schedule/ContactMenu'
import { talkItems, type ContactItem } from '../schedule/contactItems'
import { dueWhen, installmentText } from './installmentText'
import { INSTALLMENTS_DUE_KEY, useInstallmentsDue } from './installmentsDueQuery'
import '../switch.css'
import './installmentsDue.css'

type Me = Schemas['BookingViewsMe']
type Board = Schemas['InstallmentDuesBoard']
type Due = Schemas['InstallmentDuesDue']
type Auto = Schemas['AutoRemindersControllerAutoRemindersView']

/**
 * «Платежи по рассрочке» (идеи из исследования программ, V393 бэкенда): кто просрочил платёж по графику в плане и у кого
 * он в ближайшие 7 дней. Там, где касса уже смотрит: регистратуре — на экране «Кассы», руководителю — сверху «Должников»;
 * число просрочивших — красным в меню. В строке — «Связаться» (звонок, WhatsApp с готовым текстом: сумма и дата) и
 * «Оплачено» одним нажатием (деньги приняли мимо кассы Tish; «Вернуть» — сразу под строкой). Принятая в Tish оплата
 * закрывает платёж сама. Внизу — включено ли напоминание ботом (накануне и о просрочке); руководитель включает здесь же.
 * Пусто — блока нет.
 */
export function InstallmentsDue({ me, enabled, onOpenPatient }: {
  me: Me
  enabled: boolean
  onOpenPatient?: (patientId: number) => void
}) {
  const client = useQueryClient()
  const board = useInstallmentsDue(enabled)
  // Последний «Оплачено» — чтобы ошибку нажатия можно было сразу вернуть
  const [undo, setUndo] = useState<{ id: number; name: string } | null>(null)
  const mark = useMutation<Board, ApiError, { id: number; paid: boolean; name: string }>({
    mutationFn: ({ id, paid }) => unwrap(api.PUT('/api/plans/installments/{installmentId}/paid', {
      params: { path: { installmentId: id } }, body: { paid },
    })),
    onSuccess: (now, v) => {
      client.setQueryData(INSTALLMENTS_DUE_KEY, now)
      setUndo(v.paid ? { id: v.id, name: v.name } : null)
    },
  })
  const data = board.data
  if (!enabled || board.isPending || board.error || !data || (!data.rows.length && !undo)) return null
  const clinic = me.clinic?.brandName || me.clinic?.name
  const late = data.rows.filter((r) => r.overdue)
  const soon = data.rows.filter((r) => !r.overdue)
  return (
    <section className="card-block installments-due" aria-label="Платежи по рассрочке">
      <h2>Платежи по рассрочке</h2>
      {data.overdueCount > 0 && <p className="installments-sum">Просрочили: <b className="num tone-bad">{data.overdueCount} · {somText(data.overdueSom)}</b></p>}
      {late.length > 0 && <DueList title="Просрочили" rows={late} clinic={clinic} busy={mark.isPending} onOpenPatient={onOpenPatient}
        onPaid={(r) => mark.mutate({ id: r.installmentId, paid: true, name: r.fullName })} />}
      {soon.length > 0 && <DueList title="В ближайшие 7 дней" rows={soon} clinic={clinic} busy={mark.isPending} onOpenPatient={onOpenPatient}
        onPaid={(r) => mark.mutate({ id: r.installmentId, paid: true, name: r.fullName })} />}
      {undo && (
        <p className="installments-undo" role="status">Отмечено «оплачено»: {undo.name}.{' '}
          <button type="button" className="btn ghost small" disabled={mark.isPending}
            onClick={() => mark.mutate({ id: undo.id, paid: false, name: undo.name })}>Вернуть</button></p>
      )}
      {mark.error && <p className="error" role="alert">{mark.error.message}</p>}
      <BotReminders on={data.remindersOn} admin={Boolean(me.admin)} />
    </section>
  )
}

function DueList({ title, rows, clinic, busy, onPaid, onOpenPatient }: {
  title: string
  rows: Due[]
  clinic?: string
  busy: boolean
  onPaid: (row: Due) => void
  onOpenPatient?: (patientId: number) => void
}) {
  return (
    <>
      <h3 className="installments-head">{title} <span className="hint num">· {rows.length}</span></h3>
      <ul className="calm-list" aria-label={title}>
        {rows.map((r) => (
          <CalmRow key={r.patientId} open={onOpenPatient ? () => onOpenPatient(r.patientId) : null} name={r.fullName}
            flags={r.overdue && <span className="chip calm-flag s-bad">Просрочен {r.daysLate} дн.</span>}
            sub={[r.overdue ? `платёж ${dayMonth(r.dueOn)}` : `платёж ${dayMonth(r.dueOn)}, ${dueWhen(r)}`, r.overdueSom > r.amountSom ? `всего просрочено ${somText(r.overdueSom)}` : null,
              remindedText(r.remindedAt ?? undefined) && `бот ${remindedText(r.remindedAt ?? undefined)}`].filter(Boolean).join(' · ')}
            meta={<span className={r.overdue ? 'debt-sum num' : 'num calm-meta-strong'}>{somText(r.amountSom)}</span>}
            action={(
              <span className="installments-actions">
                <ContactMenu items={contacts(r, clinic)} />
                <button type="button" className="btn" disabled={busy} onClick={() => onPaid(r)}
                  aria-label={`Оплачено: ${r.fullName}, ${somText(r.amountSom)}`}>Оплачено</button>
              </span>
            )} />
        ))}
      </ul>
    </>
  )
}

/** Звонок и WhatsApp, плюс WhatsApp с готовым текстом о платеже (номер представителя, если есть). */
function contacts(r: Due, clinic?: string): ContactItem[] {
  const phone = r.contactPhone ?? undefined
  return [...talkItems({ phone }, { whatsapp: false }), ...(phone ? [{
    label: 'WhatsApp: напомнить о платеже', group: 'contact' as const, icon: 'whatsapp', hint: 'сумма и дата, готовый текст',
    onSelect: () => openLink(whatsappUrl(phone, installmentText(r, clinic))),
  }] : [])]
}

/** Напоминание ботом накануне: руководитель включает прямо здесь, остальным — словами. */
function BotReminders({ on, admin }: { on: boolean; admin: boolean }) {
  const client = useQueryClient()
  const auto = useQuery<Auto, ApiError>({ queryKey: ['auto-reminders'], queryFn: () => unwrap(api.GET('/api/clinic/auto-reminders')), enabled: admin })
  const save = useMutation<Auto, ApiError, boolean>({
    mutationFn: (value) => unwrap(api.PUT('/api/clinic/auto-reminders', {
      body: { enabled: Boolean(auto.data?.enabled), installmentReminders: value },
    })),
    onSuccess: (now) => {
      client.setQueryData(['auto-reminders'], now)
      void client.invalidateQueries({ queryKey: INSTALLMENTS_DUE_KEY })
    },
  })
  const checked = save.isPending ? save.variables : on
  if (!admin) {
    return <p className="hint small">{on ? 'Бот напоминает пациентам накануне платежа и через 1, 3 и 7 дней просрочки (сумма и дата).' : 'Бот о платежах не напоминает — включает руководитель.'}</p>
  }
  return (
    <label className="toggle-row installments-bot">
      <span className="toggle-row-text">
        <strong>Бот напоминает накануне платежа</strong>
        <span className="hint">Пациенту в боте — сумма и дата, один раз на платёж. Без услуг и диагнозов.</span>
      </span>
      <input type="checkbox" role="switch" className="switch" checked={checked} disabled={save.isPending || !auto.data}
        aria-label="Бот напоминает накануне платежа" onChange={(e) => save.mutate(e.target.checked)} />
      {save.error && <span className="error" role="alert">{save.error.message}</span>}
    </label>
  )
}
