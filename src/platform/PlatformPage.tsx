import { useState, type ReactNode } from 'react'

import type { Schemas } from '../api/client'
import { ClinicsTab } from './ClinicsTab'
import { LabsTab } from './LabsTab'
import { AiUsageTab } from './AiUsageTab'
import { BroadcastTab, TicketsTab } from './OwnerTabs'
import { AnalyticsTab } from './AnalyticsTab'
import { FinanceTab } from './FinanceTab'
import { HealthTab } from './HealthTab'
import { OutreachTab } from './OutreachTab'
import { SettingsTab } from './SettingsTab'
import { StaffNoticeTab } from './StaffNoticeTab'
import { SurveysTab } from './surveys/SurveysTab'
import { ReviewsTab } from './ReviewsTab'
import { WorksTab } from './WorksTab'
import { ModeSwitch } from './ModeSwitch'
import { usePlatformMode } from './modes'
import { usePlatformTickets } from './attention'
import { HeadSlotProvider, PageHead } from '../layout/PageHead'
import { useHeadSlot } from '../layout/headSlot'
import { SectionTitle } from '../layout/section'
import { useSection } from '../layout/useSection'
import { ItemsList } from '../layout/ItemsList'
import { useItemsList } from '../layout/itemPages'
import { PlatformGoalsTab } from '../more/DoctorGoals'

type Me = Schemas['BookingViewsMe']
type Tab = 'clinics' | 'labs' | 'analytics' | 'goals' | 'finance' | 'feedback' | 'mailing' | 'health' | 'ai' | 'settings'

const FEEDBACK = [{ value: 'tickets', label: 'Обращения' }, { value: 'surveys', label: 'Опросы' }, { value: 'reviews', label: 'Отзывы пациентов' },
  { value: 'works', label: 'До и после' }] as const
const MAILING = [{ value: 'one', label: 'По одной (WhatsApp и Instagram)' }, { value: 'all', label: 'Всем сразу (руководителям)' }, { value: 'staff', label: 'Уведомление всем' }] as const

/**
 * «Платформа» — команда Tish (2026-11-14 — 9 вкладок вместо 14; «Маркетинг» убран 2026-11-27): «Клиники», «Лаборатории»
 * (2026-12-28) и опросы — менеджеры и владелец; остальное — только владелец: аналитика, финансы, «Обратная связь» (обращения клиник | опросы
 * сотрудников | отзывы пациентов — скрыть с сайта | «До и после» — работы на сайтах клиник, их видят и менеджеры), «Рассылка клиникам» (по одной в WhatsApp | всем сразу руководителям в бот | «Уведомление всем» — сотрудникам в колокольчик и бот), здоровье сервера,
 * расход ИИ и «Настройки» (тарифы, договор с клиниками, оплата, менеджеры…). Права проверяет сервер (/api/platform/*).
 */
export function PlatformPage({ me }: { me: Me }) {
  // Подраздел — вкладкой над страницей, адрес #/platform/<подраздел>[/<режим>]; права — layout/nav.ts
  const { sub, subTitle } = useSection('platform', me)
  const tab = (sub ?? 'clinics') as Tab
  // Телефон, из «Ещё» без подраздела в адресе — сначала список подразделов (layout/ItemsList)
  const listed = useItemsList('platform')
  const [slot, setSlot] = useHeadSlot()
  const [panel, setPanel] = useState(false)
  // «Обращения» — с красным числом, пока клиники ждут ответа (platform/attention.ts)
  const tickets = usePlatformTickets(me)
  const feedbackModes = me.owner
    ? FEEDBACK.map((m) => (m.value === 'tickets' ? { ...m, count: tickets, countLabel: `Обращения: ${tickets} без ответа` } : m))
    // Менеджеры Tish — опросы и модерация «до / после» (V468); обращения и отзывы — только владелец
    : FEEDBACK.filter((m) => m.value === 'surveys' || m.value === 'works')
  const [feedback, setFeedback] = usePlatformMode('feedback', feedbackModes)
  const [mailing, setMailing] = usePlatformMode('mailing', MAILING)
  const mode = tab === 'feedback' ? feedback : tab === 'mailing' ? mailing : ''
  // Сменили подраздел или режим — карточка справа прежнего закрыта (её закроет и сам подраздел, но отступ под неё — здесь)
  const view = `${tab}/${mode}`
  const [panelView, setPanelView] = useState(view)
  if (panelView !== view) {
    setPanelView(view)
    setPanel(false)
  }
  const modes = tab === 'feedback' ? <ModeSwitch label="Обратная связь" options={feedbackModes} value={feedback} onChange={setFeedback} />
    : tab === 'mailing' ? <ModeSwitch label="Как отправить" options={MAILING} value={mailing} onChange={setMailing} />
      : null
  const header = (
    <>
      <PageHead slotRef={setSlot} title={<>
        <SectionTitle page="platform" title="Платформа" subTitle={subTitle} />
      </>} />
      {modes}
    </>
  )
  if (listed) return <ItemsList page="platform" title="Платформа" />
  const inMain = (body: ReactNode) => <section className="schedule-main">{header}{body}</section>
  return (
    <HeadSlotProvider slot={slot}>
    <div className={panel ? 'schedule with-panel' : 'schedule'}>
      {tab === 'clinics' && <ClinicsTab me={me} header={header} onPanel={setPanel} />}
      {tab === 'labs' && <LabsTab me={me} header={header} onPanel={setPanel} />}
      {tab === 'feedback' && (feedback === 'tickets' ? <TicketsTab header={header} onPanel={setPanel} />
        : feedback === 'reviews' ? inMain(<ReviewsTab />) : feedback === 'works' ? inMain(<WorksTab />) : inMain(<SurveysTab />))}
      {tab === 'settings' && <SettingsTab header={header} onPanel={setPanel} />}
      {tab === 'analytics' && inMain(<AnalyticsTab />)}
      {tab === 'goals' && inMain(<PlatformGoalsTab />)}
      {tab === 'finance' && inMain(<FinanceTab />)}
      {tab === 'mailing' && (mailing === 'all' ? inMain(<BroadcastTab />) : mailing === 'staff' ? inMain(<StaffNoticeTab />)
        : <OutreachTab header={header} onPanel={setPanel} />)}
      {tab === 'health' && inMain(<HealthTab />)}
      {tab === 'ai' && inMain(<AiUsageTab />)}
    </div>
    </HeadSlotProvider>
  )
}
