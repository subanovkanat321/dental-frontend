import { dateOf, formatPhone, timeOf } from '../../lib/time'
import { linkDayText } from '../linkPage'
import { useLab } from './labContext'
import { nextStage, type Work } from './labData'
import { LabIcon } from './LabIcon'
import { LabOrderForm } from './LabOrderForm'
import { orderText } from './labOrderTexts'
import { ownText, STATUSES, type OwnStatus } from './labOwnTexts'
import { Stepper } from './LabOwnOrder'
import { tishClinicHref } from './labRoute'
import { OrderTeam } from './LabTeam'
import { LabToothMap } from './LabToothMap'
import { teethOf } from './labTeethCodes'
import { LabCard, LabEmpty, LabPage } from './LabUi'
import { unitsOf } from './labUnits'
import { LabWork } from './LabWork'
import { useLabOrder } from './useLabOrder'

/** Наряд клиники Tish в кабинете: то же, что по ссылке, но с меню, шагами работы и техниками. */
export function TishOrderPage({ labId, number }: { labId: number; number: number }) {
  const { lang, tr, works, reload, go } = useLab()
  const ot = orderText(lang)
  const path = `/web/l/my/${labId}/${number}`
  const order = useLabOrder(path, lang)
  const { page, state } = order
  const known = works.find((w) => w.labId === labId && w.number === number)
  const back = { href: '#/orders', label: tr('allOrders') }
  const title = ot('order', { n: number })
  if (!page) return <LabPage title={title} back={back}>{state === 'loading' ? <p className="hint">{tr('loading')}</p> : <LabEmpty icon="orders" title={state === 'offline' ? tr('noData') : tr('gone')} />}</LabPage>
  const open = page.state === 'OPEN'
  const teeth = [...new Set(teethOf([page.teeth, ...page.works.map((x) => x.teeth)].filter(Boolean).join(' ')))]
  // Шаги показывают то, что в самом наряде: список обновится следом
  const now = STATUSES.find((s) => s === page.status)
  const work: Work = { ...(known ?? { key: `tish-${labId}-${number}`, number, clinicKey: `tish-${labId}`, clinic: page.clinicName, clinicHref: tishClinicHref(labId), href: '', work: page.work ?? '', rework: page.rework, labId }), dueOn: page.dueOn, stage: now ?? 'NEW' }
  const pick = (status: OwnStatus) => void order.save(status).then((ok) => { if (ok) void reload() })
  const next = nextStage(work)
  return (
    <LabPage title={title} sub={<><a href={tishClinicHref(labId)}>{page.clinicName}</a>{page.sentOn && ` · ${ot('from', { date: linkDayText(lang, page.sentOn) })}`}{page.doctorName && ` · ${page.doctorName}`}</>} back={back}
      actions={<>
        {page.clinicPhone && <a className="btn" href={`tel:+${page.clinicPhone}`} title={formatPhone(page.clinicPhone)}><LabIcon name="phone" size={18} />{ot('call')}</a>}
        {page.doctorPhone && <a className="btn" href={`tel:+${page.doctorPhone}`} title={formatPhone(page.doctorPhone)}><LabIcon name="phone" size={18} />{ot('callDoctor')}</a>}
      </>}>
      {page.state === 'CANCELLED' ? <LabCard title={ot('cancelled')} className="is-late"><p>{ot('cancelledHint')}</p></LabCard> : (
        <div className="lab-cols is-even is-order">
          <div className="lab-col">
            {page.state === 'FITTED' && <p className="lab-card supplier-done" role="status">{ot('fitted')}</p>}
            {open && (
              <LabCard title={ot('status')} className="is-status">
                {!now && <p className="hint">{ot('noStatus')}</p>}
                <Stepper work={work} onPick={pick} />
                {next && <button type="button" className="btn primary lab-start-btn" disabled={order.busy} onClick={() => pick(next)}><LabIcon name="check" size={18} />{next === 'ACCEPTED' ? tr('accept') : ownText(lang)(next)}</button>}
              </LabCard>
            )}
            <LabWork page={page} lang={lang} />
            {teeth.length > 0 && <LabCard title={ot('teeth')}><LabToothMap lang={lang} teeth={teeth} /></LabCard>}
          </div>
          <div className="lab-col">
            <LabOrderForm order={{ ...order, save: (s) => order.save(s).then((ok) => { if (ok) void reload(); return ok }) }} lang={lang} className="lab-card lab-orderform" />
            <OrderTeam path={path} lang={lang} units={unitsOf(page)} open={open} onTeam={() => go('#/team')} />
            {page.updatedAt && <p className="hint small">{ot('updated', { when: `${linkDayText(lang, dateOf(page.updatedAt))}, ${timeOf(page.updatedAt)}` })}</p>}
          </div>
        </div>
      )}
    </LabPage>
  )
}
