import type { Schemas } from '../api/client'
import { HeadSlotProvider, PageHead } from '../layout/PageHead'
import { useHeadSlot } from '../layout/headSlot'
import { SectionTitle } from '../layout/section'
import { isDemoSession } from '../lib/demo'
import { LabInvite } from './LabInvite'
import { LabTab } from './LabTab'

type Me = Schemas['BookingViewsMe']

/**
 * Раздел «Лаборатория» (#/lab) — с 2026-12-03 свой пункт меню (аудит: под «Склад → Лаборатория» её не находили и писали
 * технику в WhatsApp мимо Tish). Подразделов нет; старый адрес #/stock/lab ведёт сюда (lib/route). Права — прежние: раздел
 * у всех сотрудников клиники, что видит каждый — решает сервер (LabOrders). Инструменты списка — в шапке (LabTab).
 */
export function LabPage({ me, initialOrder, onOpenPatient, onBook }: {
  me: Me
  /** «Открыть» под напоминанием в боте («завтра примерка» / «завтра срок») — этот заказ */
  initialOrder?: number
  onOpenPatient?: (patientId: number) => void
  onBook?: (patientId: number, doctorId: number) => void
}) {
  const [slot, setSlot] = useHeadSlot()
  return (
    <div className="schedule">
      <section className="schedule-main">
        <HeadSlotProvider slot={slot}>
          <PageHead title={<SectionTitle page="lab" title="Лаборатория" />} slotRef={setSlot} />
          {!isDemoSession() && <LabInvite />}
          <LabTab me={me} initialOrder={initialOrder} onOpenPatient={onOpenPatient} onBook={onBook} />
        </HeadSlotProvider>
      </section>
    </div>
  )
}
