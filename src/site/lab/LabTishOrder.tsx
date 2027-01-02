import { useLab } from './labContext'
import { unfinished } from './labData'
import { LabFiles } from './LabFiles'
import { finishStages } from './labFinish'
import { LabMissing } from './LabMissing'
import { LabOrderScreen } from './LabOrderScreen'
import { LabReworks } from './LabReworks'
import { orderText } from './labOrderTexts'
import type { OwnStatus } from './labOwnTexts'
import { tishClinicHref, tishOrderHref } from './labRoute'
import { OrderTeam } from './LabOrderTeam'
import { LabEmpty, LabPage } from './LabUi'
import { unitsOf } from './labUnits'
import { useLabOrder } from './useLabOrder'

/** Наряд клиники Tish в кабинете: то же, что по ссылке, и ещё — кто из техников делает. */
export function TishOrderPage({ labId, number }: { labId: number; number: number }) {
  const { lang, tr, works, reload, go } = useLab()
  const path = `/web/l/my/${labId}/${number}`
  const order = useLabOrder(path, lang)
  const { page, state } = order
  const back = { href: '#/orders', label: tr('allOrders') }
  const steps = works.find((w) => w.labId === labId && w.number === number)?.steps
  const saved = async (status?: OwnStatus) => {
    if (status && unfinished({ steps }, status)) await finishStages(lang, path)
    await reload()
  }
  if (!page) return <LabPage title={orderText(lang)('order', { n: number })} back={back}>{state === 'loading' ? <p className="hint">{tr('loading')}</p> : <LabEmpty icon="orders" title={state === 'offline' ? tr('noData') : tr('gone')} />}</LabPage>
  return (
    <LabOrderScreen page={page} order={order} lang={lang} back={back} clinicHref={tishClinicHref(labId)} blankHref={`${tishOrderHref(labId, number)}/blank`} onSaved={(status) => void saved(status)} onRead={() => void reload()} steps={steps}
      missing={(ask) => <LabMissing number={number} works={page.works ?? []} dueOn={page.dueOn} extra={page.note} onAsk={ask} />}
      reworks={<LabReworks path={path} stamp={page.status} />}
      team={<OrderTeam path={path} lang={lang} units={unitsOf(page)} open={page.state === 'OPEN'} marked={page.status === 'DONE' || page.status === 'SHIPPED'} stamp={`${page.status}/${steps?.done}`} onTeam={() => go('#/team')} />} files={<LabFiles path={path} passport={page.state === 'FITTED' || page.state === 'OPEN' && (page.status === 'DONE' || page.status === 'SHIPPED')} />} />
  )
}
