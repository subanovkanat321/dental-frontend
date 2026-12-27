import { useLab } from './labContext'
import { LabOrderScreen } from './LabOrderScreen'
import { orderText } from './labOrderTexts'
import { tishClinicHref } from './labRoute'
import { OrderTeam } from './LabTeam'
import { LabEmpty, LabPage } from './LabUi'
import { unitsOf } from './labUnits'
import { useLabOrder } from './useLabOrder'

/** Наряд клиники Tish в кабинете: то же, что по ссылке, и ещё — кто из техников делает. */
export function TishOrderPage({ labId, number }: { labId: number; number: number }) {
  const { lang, tr, reload, go } = useLab()
  const path = `/web/l/my/${labId}/${number}`
  const order = useLabOrder(path, lang)
  const { page, state } = order
  const back = { href: '#/orders', label: tr('allOrders') }
  if (!page) return <LabPage title={orderText(lang)('order', { n: number })} back={back}>{state === 'loading' ? <p className="hint">{tr('loading')}</p> : <LabEmpty icon="orders" title={state === 'offline' ? tr('noData') : tr('gone')} />}</LabPage>
  return (
    <LabOrderScreen page={page} order={order} lang={lang} back={back} clinicHref={tishClinicHref(labId)} onSaved={() => void reload()}
      team={<OrderTeam path={path} lang={lang} units={unitsOf(page)} open={page.state === 'OPEN'} onTeam={() => go('#/team')} />} />
  )
}
