import { useState } from 'react'

import type { Schemas } from '../api/client'
import { labPath, labUrl } from '../lib/labSite'
import { myDoctorDefault } from '../lib/roles'
import { inTelegram } from '../lib/telegram'
import { somText } from '../lib/time'
import { CITY_BUTTON } from '../citydir/api'
import { CityDirectory } from '../citydir/CityDirectory'
import { DirectorySheet } from '../clinic/DirectorySheet'
import { EmptyState } from '../layout/EmptyState'
import { Fold } from '../layout/Fold'
import { HeadTools } from '../layout/PageHead'
import { Loading } from '../layout/Loading'
import { DoctorFilter } from '../layout/DoctorFilter'
import { doctorOptions } from '../layout/doctorOptions'
import { Select } from '../layout/Select'
import { useArchiveLab, useExpensesWithoutWork, useLabDebts, useLabOrder, useLabOrders, useLabs, type Expense, type Lab } from './api'
import { BoardLinkDialog } from './BoardLinkDialog'
import { ExpenseLine } from './ExpenseLine'
import { orderFrom } from './fromExpense'
import { LabForm, LabOrderDialog } from './LabOrderDialog'
import { LabIncoming } from './LabIncoming'
import { LabRow } from './LabRow'
import { groupOrders, seesLabMoney, type LabGroups } from './text'
import { useNotTechnician } from './useNotTechnician'
import { useLabActions } from './useLabActions'
import './lab.css'

type Me = Schemas['BookingViewsMe']

/**
 * Раздел «Лаборатория» (LabPage; до 2026-12-03 — вкладка «Склада»): заказ-наряды технику спокойным списком — «Ждём» (по сроку, просроченные — красным),
 * «Готово — ждёт установки» (по примерке), свёрнуто «Установлено». Фильтры — лаборатория и врач (тем, кто видит
 * всех); сверху — «Должны лабораториям: N сом» (кто видит расходы). «Лаборатории» — справочник, «＋ Заказ» — новый.
 * Расход технику записали, а работы нет (2026-12-28) — под долгом строка «Расходы на техника без заказа»: сделать заказом или связать.
 */
export function LabTab({ me, initialOrder, onOpenPatient, onBook }: {
  me: Me
  /** «Открыть» под предупреждением в боте — этот заказ */
  initialOrder?: number
  onOpenPatient?: (patientId: number) => void
  /** «Записать на примерку» после «Пришла» — новая запись с пациентом и врачом */
  onBook?: (patientId: number, doctorId: number) => void
}) {
  const [labId, setLabId] = useState<number | ''>('')
  const [doctorId, setDoctorId] = useState<number | ''>(() => (me.admin || me.reception ? myDoctorDefault(me) ?? '' : ''))
  // 0 — работы, у которых лаборатория не указана
  const byLab = labId === '' ? {} : labId === 0 ? { noLab: true } : { labId }
  const filter = { ...byLab, doctorId: doctorId === '' ? undefined : doctorId }
  const open = useLabOrders({ fitted: false, ...filter })
  const [showFitted, setShowFitted] = useState(false)
  // Архив грузим сразу: пустой — строки «Установлено» нет вовсе (под «Работ нет» она сбивала с толку)
  const fitted = useLabOrders({ fitted: true, ...filter }, true)
  const labs = useLabs()
  const money = seesLabMoney(me)
  const debts = useLabDebts(money)
  const loose = useExpensesWithoutWork(money)
  const notTech = useNotTechnician()
  const [making, setMaking] = useState<Expense | null>(null)
  const { actions, dialogs, error, busyId } = useLabActions(me, onOpenPatient, onBook)
  const [creating, setCreating] = useState(false)
  const [directory, setDirectory] = useState<false | 'list' | 'new'>(false)
  const [city, setCity] = useState(false)
  const [linkFor, setLinkFor] = useState<Lab | null>(null)
  const seesAll = Boolean(me.admin || me.reception)
  const doctors = (me.doctors ?? []).filter((d) => d.active !== false)
  const groups = groupOrders(open.data ?? [])
  // Сколько работ у каждого врача — под именем в выборе врача: тот же запрос, что список при «Все врачи» (кэш общий)
  const pickDoctor = seesAll && doctors.length > 1
  const everyone = useLabOrders({ fitted: false, ...byLab }, pickDoctor)
  const workText = (orders: Schemas['LabOrderView'][] | undefined) => (orders ? labCountText(groupOrders(orders)) : undefined)

  // Пришли из бота («Открыть» под предупреждением) — сразу этот заказ; закрыли — больше не открываем
  const [linkClosed, setLinkClosed] = useState(false)
  const linked = useLabOrder(initialOrder)
  const linkedOrder = !linkClosed && linked.data ? linked.data : null

  const row = (o: Schemas['LabOrderView']) => (
    <LabRow key={o.id} order={o} showDoctor={seesAll && doctorId === ''} busy={busyId === o.id} actions={actions} />
  )

  return (
    <div className="calm-stack lab">
      <HeadTools>
        {(labs.data?.length ?? 0) > 1 || labId === 0 || (labs.data?.length === 1 && open.data?.some((o) => o.labId == null)) ? (
          <Select aria-label="Лаборатория" value={labId} onChange={(e) => setLabId(e.target.value === '' ? '' : Number(e.target.value))}>
            <option value="">Все лаборатории</option>
            {(labs.data ?? []).map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
            <option value={0}>Не указана</option>
          </Select>
        ) : null}
        {pickDoctor && (
          <DoctorFilter label="Врач" value={doctorId === '' ? null : doctorId} onChange={(id) => setDoctorId(id ?? '')}
            options={doctorOptions(doctors, { me, sub: (d) => workText(everyone.data?.filter((o) => o.doctorId === d.id)) })}
            all={{ sub: workText(everyone.data) }} />
        )}
        <button type="button" className="btn" onClick={() => setDirectory('list')}>Лаборатории</button>
        <button type="button" className="btn" onClick={() => setCity(true)}>{CITY_BUTTON}</button>
        <button type="button" className="btn primary head-end" onClick={() => setCreating(true)}>＋ Заказ</button>
      </HeadTools>

      {money && debts.data && (debts.data.totalSom > 0 || (debts.data.comingSom ?? 0) > 0) && (
        <p className="lab-debts" role="status">
          Должны лабораториям: <strong className="num">{somText(debts.data.totalSom)}</strong>
          {debts.data.labs.length > 1 && (
            <span className="hint"> · {debts.data.labs.map((l) => `${l.name ?? 'лаборатория не указана'} — ${somText(l.som)}`).join(', ')}</span>
          )}
          {(debts.data.comingSom ?? 0) > 0 && <span className="hint"> · ещё {somText(debts.data.comingSom!)} за работы, которые у техника</span>}
        </p>
      )}
      {(loose.data?.length ?? 0) > 0 && (
        <Fold title="Расходы на техника без заказа" meta={loose.data!.length} sub="записаны в расходы, а заказа здесь нет">
          <ul className="lab-lines">
            {loose.data!.map((x) => <li key={x.id}><ExpenseLine expense={x} showPatient busy={notTech.busy} onWork={() => setMaking(x)} onNot={() => notTech.mark(x)} /></li>)}
          </ul>
        </Fold>
      )}
      {notTech.notice}
      {labs.data?.length === 0 && (
        <p className="city-hint">Лабораторий в списке пока нет. <button type="button" className="city-link" onClick={() => setCity(true)}>Возьмите из справочника города</button></p>
      )}
      {error && <p className="error" role="alert">{error.message}</p>}
      <LabIncoming />
      {open.isPending && <Loading />}
      {open.error && <p className="error">{open.error.message}</p>}
      {open.isSuccess && groups.waiting.length === 0 && groups.ready.length === 0 && (
        <EmptyState fill title="Работ в лаборатории нет">
          Отправили слепок технику — «＋ Заказ»: работа, зубы, срок и примерка. За день до примерки Tish напомнит, если работа ещё не пришла.
        </EmptyState>
      )}
      {groups.waiting.length > 0 && (
        <section className="calm-day lab-group" aria-label="Ждём">
          <h3>Ждём <span className="hint">{groups.waiting.length}</span></h3>
          <ul className="lab-cards">{groups.waiting.map(row)}</ul>
        </section>
      )}
      {groups.ready.length > 0 && (
        <section className="calm-day lab-group" aria-label="Готово — ждёт установки">
          <h3>Готово — ждёт установки <span className="hint">{groups.ready.length}</span></h3>
          <ul className="lab-cards">{groups.ready.map(row)}</ul>
        </section>
      )}
      {(fitted.data?.length ?? 0) > 0 && (
        <Fold title="Установлено пациентам" meta={fitted.data!.length} label="Установленные работы"
          defaultOpen={showFitted} onToggle={setShowFitted}>
          <ul className="lab-cards">{fitted.data!.map(row)}</ul>
        </Fold>
      )}

      {creating && <LabOrderDialog me={me} onClose={() => setCreating(false)} />}
      {making && <LabOrderDialog me={me} preset={orderFrom(making, { id: making.patientId!, fullName: making.patient ?? 'Пациент' })} onClose={() => setMaking(null)} />}
      {linkedOrder && <LabOrderDialog key={linkedOrder.id} me={me} order={linkedOrder} onClose={() => setLinkClosed(true)} />}
      {directory && <LabsDialog admin={Boolean(me.admin)} onLink={(l) => { setDirectory(false); setLinkFor(l) }} onClose={() => setDirectory(false)} startNew={directory === 'new'}
        onCity={() => { setDirectory(false); setCity(true) }} />}
      {linkFor && <BoardLinkDialog lab={linkFor} onClose={() => setLinkFor(null)} />}
      {city && <CityDirectory context="LAB" onClose={() => setCity(false)} onManual={() => { setCity(false); setDirectory('new') }} />}
      {dialogs}
    </div>
  )
}

/** Справочник лабораторий — тот же лист, что «Поставщики» (DirectorySheet): «Убрать» — старые заказы остаются. */
function LabsDialog({ admin, onLink, onClose, onCity, startNew }: { admin: boolean; onLink: (lab: Lab) => void; onClose: () => void; onCity?: () => void; startNew?: boolean }) {
  const labs = useLabs()
  const archive = useArchiveLab()
  return (
    <DirectorySheet<Lab> title="Лаборатории" intro="Зуботехнические лаборатории: номер — для заказа технику в WhatsApp и звонка."
      items={labs.data} pending={labs.isPending} addText="＋ Лаборатория" onClose={onClose}
      archive={{ keeps: 'Старые заказы останутся.', run: archive.mutate, error: archive.error }}
      form={(l, done, cancel) => <LabForm lab={l} onSaved={done} onCancel={cancel} />} onCity={onCity} startNew={startNew}
      note={(l) => (l.notified || l.page) && (
        <span className="hint small">
          {l.notified && 'Наряды приходят в Telegram'}{l.notified && l.page && ' · '}
          {l.page && <a href={labPath(l.page)} target="_blank" rel="noopener noreferrer" onClick={inTelegram(labUrl(l.page))}>Прайс и фото работ</a>}
        </span>
      )}
      extra={admin ? (l) => <button type="button" className="btn ghost small" onClick={() => onLink(l)}>Ссылка на наряды</button> : undefined} />
  )
}

/** «ждём 2 · готово 1», «работ нет» — под именем врача в выборе. */
function labCountText({ waiting, ready }: LabGroups): string {
  return [waiting.length ? `ждём ${waiting.length}` : '', ready.length ? `готово ${ready.length}` : ''].filter(Boolean).join(' · ') || 'работ нет'
}
