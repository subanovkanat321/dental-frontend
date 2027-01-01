import { useEffect, useState, type ReactNode } from 'react'

import type { Schemas } from '../../api/client'
import { QrSvg } from '../../lib/QrSvg'
import { useQr } from '../../lib/qr'
import { dateOf, formatPhone } from '../../lib/time'
import { linkDayText } from '../linkPage'
import { getJson } from '../web'
import { dayTitle } from './labAppTexts'
import { blankText } from './labBlankTexts'
import { useLab } from './labContext'
import { LabIcon } from './LabIcon'
import { orderText } from './labOrderTexts'
import { hourOf, ownText, workText } from './labOwnTexts'
import { orderLink, ownOrderHref, tishOrderHref } from './labRoute'
import type { LabTask } from './LabTaskText'
import { shownTeeth } from './labTeethCodes'
import { LabToothMap } from './LabToothMap'
import { LabEmpty, LabPage } from './LabUi'
import { useLabOrder } from './useLabOrder'

type Work = { name: string; teeth?: string; facts: string[]; text: string }
type Sheet = { title: string; number: number; href: string; path: string; clinic: string; patient?: string; doctor?: string; taken?: string; dueOn?: string; dueAt?: string; works: Work[]; note?: string }

/** Сколько пустых строк, когда этапов в заказе нет: кто что сделал, впишут ручкой. */
const HAND_ROWS = 3

/** Бланк своего заказа. */
export function OwnBlank({ id }: { id: number }) {
  const { lang, tr, data } = useLab()
  const own = ownText(lang)
  const o = data.own.orders.find((x) => x.id === id)
  if (!o) return <Gone />
  const works = o.works.map((w) => ({
    name: w.work, teeth: w.teeth, text: workText(w),
    facts: [w.teeth && `${own('teeth')}: ${w.teeth}`, w.shade && `${own('shade')}: ${w.shade}`, (w.units ?? 1) > 1 && `${own('qty')}: ${w.units}`].filter((x): x is string => Boolean(x)),
  }))
  return <Blank sheet={{ title: own('order', { n: o.number }), number: o.number, href: ownOrderHref(o.id), path: `/web/l/own/orders/${o.id}`, clinic: data.own.clients.find((c) => c.id === o.clientId)?.name ?? tr('clinic'),
    doctor: o.doctor, patient: o.mark, taken: dateOf(o.createdAt), dueOn: o.dueOn, dueAt: o.dueAt, works, note: o.note }} />
}

/** Бланк наряда клиники Tish: пациент — кодом наряда, как и везде у лаборатории. */
export function TishBlank({ labId, number }: { labId: number; number: number }) {
  const { lang, tr } = useLab()
  const ot = orderText(lang)
  const path = `/web/l/my/${labId}/${number}`
  const { page, state } = useLabOrder(path, lang)
  if (state === 'loading') return <LabPage title={ot('order', { n: number })}><p className="hint">{tr('loading')}</p></LabPage>
  if (!page || page.state === 'CANCELLED') return <Gone text={page ? ot('cancelled') : state === 'offline' ? tr('noData') : undefined} />
  const list: Schemas['LabLinkViewsWork'][] = page.works?.length ? page.works : page.work ? [{ work: page.work, teeth: page.teeth, material: page.material, shade: page.shade }] : []
  const works = list.map((w) => ({
    name: w.work, teeth: w.teeth, text: workText({ work: w.work, teeth: w.teeth, shade: w.shade }),
    facts: [w.teeth && `${ot('teeth')}: ${w.teeth}`, w.material && `${ot('material')}: ${w.material}`, w.shade && `${ot('shade')}: ${w.shade}`,
      w.quantity != null && `${ot('quantity')}: ${w.quantity}`].filter((x): x is string => Boolean(x)),
  }))
  return <Blank sheet={{ title: ot('order', { n: page.number }), number: page.number, href: tishOrderHref(labId, number), path, clinic: page.clinicName, doctor: page.doctorName,
    patient: [page.patientCode, page.patientHint].filter(Boolean).join(' · '), taken: page.sentOn, dueOn: page.dueOn, dueAt: page.dueAt, works, note: page.note }} />
}

function Gone({ text }: { text?: string }) {
  const { tr } = useLab()
  return <LabPage title={tr('orders')} back={{ href: '#/orders', label: tr('allOrders') }}><LabEmpty icon="orders" title={text ?? tr('gone')} /></LabPage>
}

/**
 * Лист, который ездит с работой: что сделать, к какому часу, кто какой этап сделал — и QR: камера телефона сразу открывает заказ.
 * Цен на нём нет — лист видят техники. Печатается как есть: цвета и дуга зубов не пропадают и на чёрно-белом принтере.
 */
function Blank({ sheet: s }: { sheet: Sheet }) {
  const { lang, tr, data } = useLab()
  const own = ownText(lang)
  const t = blankText(lang)
  const qr = useQr(orderLink(s.href))
  const [tasks, setTasks] = useState<LabTask[] | null>(null)
  useEffect(() => { void getJson<Schemas['LabTeamViewsOrderTasks']>(`${s.path}/tasks`).then((r) => setTasks(r.data?.tasks ?? [])) }, [s.path])
  const teeth = shownTeeth(s.works.map((w) => w.teeth).filter(Boolean).join(', '))
  const name = data.own.labName ?? data.cabinet.clinics[0]?.board.labName
  const due = s.dueOn ? `${dayTitle(lang, s.dueOn)}${s.dueAt ? `, ${hourOf(s.dueAt)}` : ''}` : t('noDue')
  const facts: [string, ReactNode][] = [[tr('clinic'), s.clinic], [orderText(lang)('doctor'), s.doctor], [own('mark'), s.patient], [t('taken'), s.taken && linkDayText(lang, s.taken)]]
  return (
    <LabPage sheet title={`${t('blank')} № ${s.number}`} back={{ href: s.href, label: t('toOrder') }}
      // Печатаем, когда на листе уже есть QR и этапы: без них он бесполезен
      actions={<button type="button" className="btn primary" disabled={!qr || tasks == null} onClick={() => window.print()}><LabIcon name="doc" size={18} />{t('print')}</button>}>
      <p className="hint lab-noprint">{t('hint')}</p>
      <article className="lab-sheet" aria-label={s.title}>
        <header>
          <div>
            {name && <strong>{name}</strong>}
            <span>{formatPhone(data.cabinet.labPhone)}</span>
            <h2>{s.title}</h2>
            <p className="lab-sheet-due"><span>{t('due')}</span><strong>{due}</strong></p>
          </div>
          <figure>{qr && qr !== 'error' && <QrSvg qr={qr} label={`QR: ${s.title}`} />}<figcaption>{t('qr')}</figcaption></figure>
        </header>
        <dl>{facts.filter(([, v]) => v).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
        <div className={teeth.length > 0 ? 'lab-sheet-works has-map' : 'lab-sheet-works'}>
          <section>
            <h3>{t('works')}</h3>
            <ol>{s.works.map((w, i) => <li key={i}><strong>{w.name}</strong>{w.facts.map((f) => <span key={f}>{f}</span>)}</li>)}</ol>
            {s.note && <><h3>{own('note')}</h3><p className="lab-comment">{s.note}</p></>}
          </section>
          {teeth.length > 0 && <LabToothMap lang={lang} teeth={teeth} />}
        </div>
        <Stages works={s.works} tasks={tasks ?? []} />
      </article>
    </LabPage>
  )
}

/** Путь работы с местом для подписи. Раздали не по этапам или ещё никому — пустые строки: впишут ручкой. */
function Stages({ works, tasks }: { works: Work[]; tasks: LabTask[] }) {
  const { lang } = useLab()
  const t = blankText(lang)
  const several = works.length > 1
  return (
    <table>
      <thead><tr><th>{t('stage')}</th><th>{t('who')}</th><th>{t('done')}</th></tr></thead>
      {tasks.length === 0 ? <tbody>{Array.from({ length: HAND_ROWS }, (_, i) => <tr key={i}><td /><td /><td /></tr>)}</tbody> : works.map((w, line) => {
        const mine = tasks.filter((x) => several ? x.step != null && x.line === line : true)
        return mine.length > 0 && (
          <tbody key={line}>
            {several && <tr><th colSpan={3} scope="rowgroup">{w.text}</th></tr>}
            {mine.map((x) => <Row key={x.id} task={x} />)}
          </tbody>
        )
      })}
      {several && tasks.some((x) => x.step == null) && <tbody>{tasks.filter((x) => x.step == null).map((x) => <Row key={x.id} task={x} />)}</tbody>}
    </table>
  )
}

function Row({ task: t }: { task: LabTask }) {
  return <tr><td>{t.operation ?? t.work}{t.units > 1 && ` × ${t.units}`}</td><td>{t.techName}</td><td>{t.doneAt && <><LabIcon name="check" size={16} /> {dateOf(t.doneAt).split('-').reverse().slice(0, 2).join('.')}</>}</td></tr>
}
