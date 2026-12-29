import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { lazy, Suspense, useState } from 'react'

import { api, unwrap, type Schemas } from '../../api/client'
import { ElasticMap } from '../../medical/ElasticMap'
import { parseHooks } from '../../medical/elasticHooks'
import { LineIcon } from '../../layout/LineIcon'
import { todayIn } from '../../lib/time'
import { dateYear, type Lang } from '../i18n'
import { bracesWords } from '../cabinet/bracesText'
import type { CT } from '../cabinet/texts'
import { callName } from './names'
import { PaCard } from './ui'

type Card = Schemas['MyBracesCard']
type Part = Schemas['PatientBracesPart']

const BracesDialog = lazy(() => import('../cabinet/BracesDialog').then((m) => ({ default: m.BracesDialog })))

const DAY = 86_400_000
/** Как на сервере (WireDueReminders): 6 недель. */
const WIRE_DUE_DAYS = 42

/** Название установки простыми словами: «Дуга 16, круглая» / «Резинки II класса…». */
function partTitle(p: Part, lang: Lang): string {
  const w = bracesWords(lang)
  if (p.kind === 'WIRE') return `${w.wire} ${p.label ?? ''}${p.shape ? `, ${w.shape[p.shape] ?? ''}` : ''}`.trim()
  if (p.kind === 'LIGATURE') return w.ligature[p.variant ?? ''] ?? w.ligatureTitle
  if (p.kind === 'SPRING') return w.spring[p.variant ?? ''] ?? w.springTitle
  return w.elastic[p.variant ?? ''] ?? w.elasticTitle
}

/** Пояснение к строке: чем дуга полезна / как носить резинки. */
function partNote(p: Part, lang: Lang): string {
  const w = bracesWords(lang)
  const bits: string[] = []
  if (p.kind === 'WIRE' && p.material) bits.push(w.material[p.material] ?? '')
  if (p.kind === 'ELASTIC') {
    if (p.size) bits.push(`${p.size}″`)
    if (p.force) bits.push(w.force[p.force] ?? '')
    if (p.side) bits.push(w.side[p.side] ?? '')
  }
  if (p.detail) bits.push(p.detail)
  return bits.filter(Boolean).join(' · ')
}

/**
 * «Мои брекеты»: что стоит сейчас (дуги по челюстям, лигатуры, пружины, резинки) и как менялись дуги — свои и ребёнка без своего
 * Telegram. Из журнала ортодонта, только чтение; заметок врача и его имени сервер не отдаёт. Нет журнала — раздела нет.
 */
export function Braces({ t, lang }: { t: CT; lang: Lang }) {
  const braces = useQuery({ queryKey: ['patient-braces'], queryFn: () => unwrap(api.GET('/api/patient/braces')) })
  const cards = braces.data?.cards ?? []
  if (braces.isError) return <p className="error" role="alert">{t('loadError')}</p>
  if (!cards.length) return null
  return (
    <PaCard title={t('bracesTitle')} icon="tooth" tone="clinics" hint={t('bracesHint')}>
      {cards.map((c) => <BracesCard key={c.patientId} c={c} many={cards.length > 1} t={t} lang={lang} />)}
    </PaCard>
  )
}

function BracesCard({ c, many, t, lang }: { c: Card; many: boolean; t: CT; lang: Lang }) {
  const w = bracesWords(lang)
  const [now] = useState(() => Date.now())
  const wires = c.wires
  const [open3d, setOpen3d] = useState(false)
  const client = useQueryClient()
  const change = useMutation({
    mutationFn: () => unwrap(api.POST('/api/patient/braces/{patientId}/tray', { params: { path: { patientId: c.patientId } } })),
    onSuccess: (fresh) => client.setQueryData(['patient-braces'], fresh),
  })
  const changes = Math.max(0, wires.length - 1)
  // Самая новая стоящая дуга: стоит от 6 недель — подсказка «пора на замену» (бот пишет о том же один раз)
  const newest = c.active.filter((p) => p.kind === 'WIRE').map((p) => Date.parse(`${p.placedOn}T00:00:00+06:00`)).sort((a, b) => b - a)[0]
  const wireDue = newest !== undefined && (now - newest) / DAY >= WIRE_DUE_DAYS
  return (
    <article className="pa-inset pa-braces">
      {(many || c.patientName) && <h3>{[c.patientName && callName(c.patientName), many && c.clinicName].filter(Boolean).join(' · ')}</h3>}
      {c.expander && <ExpanderLine c={c} t={t} lang={lang} />}
      {c.active.length === 0 ? !c.expander && <p className="pa-hint">{t('bracesNone')}</p> : (
        <ul className="pa-dots">
          {c.active.map((p, i) => {
            const days = Math.max(0, Math.floor((now - Date.parse(`${p.placedOn}T00:00:00+06:00`)) / DAY))
            return (
              <li key={i}>
                <strong>{p.jaw ? `${w.jaw[p.jaw]}: ` : ''}{partTitle(p, lang)}</strong>
                {partNote(p, lang) && <span className="pa-hint">{partNote(p, lang)}</span>}
                {p.hooks && <><ElasticMap hooks={parseHooks(p.hooks)} mirror lang={lang} /><span className="pa-hint">{t('elasticHint')}</span></>}
                <span className="pa-hint">{t('bracesSince', { date: dateYear(lang, p.placedOn) })} · {w.days(days)}</span>
              </li>
            )
          })}
        </ul>
      )}
      {c.progress?.alignerTrays ? <TrayLine c={c} t={t} lang={lang} change={change} /> : null}
      {wireDue && <p className="pa-banner is-wait" role="status">{t('bracesDue')}</p>}
      {changes > 0 && <p className="pa-hint">{t('bracesChanges', { n: String(changes) })}</p>}
      {c.progress && (
        <>
          <button type="button" className="btn primary" onClick={() => setOpen3d(true)}><LineIcon name="tooth" size={18} />{t('bracesView3d')}</button>
          {open3d && (
            <Suspense fallback={null}>
              <BracesDialog progress={c.progress} active={c.active} t={t} lang={lang} onClose={() => setOpen3d(false)} />
            </Suspense>
          )}
        </>
      )}
    </article>
  )
}

/**
 * Расширитель нёба: сколько раз крутить ключ сегодня и сколько сделано всего. Пределы держит сервер, здесь кнопка просто
 * пропадает: лишний поворот вреден. Ошибочное нажатие сегодняшнего дня можно отменить.
 */
function ExpanderLine({ c, t, lang }: { c: Card; t: CT; lang: Lang }) {
  const x = c.expander!
  const client = useQueryClient()
  const path = { params: { path: { patientId: c.patientId } } }
  const turn = useMutation({
    mutationFn: (undo: boolean) => unwrap(undo ? api.POST('/api/patient/braces/{patientId}/turn/undo', path) : api.POST('/api/patient/braces/{patientId}/turn', path)),
    onSuccess: (fresh) => client.setQueryData(['patient-braces'], fresh),
  })
  const [day] = useState(() => todayIn())
  const early = x.startedOn > day
  const over = x.done >= x.total
  const left = Math.min(x.perDay - x.today, x.total - x.done)
  return (
    <div className="pa-tray">
      <h4>{t('expTitle')}</h4>
      <p><strong>{t('expCount', { n: String(x.done), m: String(x.total) })}</strong></p>
      <progress className="pa-exp-bar" max={x.total} value={x.done} aria-label={t('expTitle')} />
      {over ? <p className="pa-banner is-wait" role="status">{t('expDone')}</p>
        : early ? <p className="pa-hint">{t('expEarly', { date: dateYear(lang, x.startedOn) })}. {t('expPlan', { n: String(x.perDay) })}</p>
          : left <= 0 ? <p role="status">{t('expToday')}</p> : (
            <>
              <button type="button" className="btn primary" disabled={turn.isPending} onClick={() => turn.mutate(false)}>{t('expButton')}</button>
              <p className="pa-hint">{t('expLeft', { n: String(left) })}. {t('expHint')}</p>
            </>
          )}
      {x.today > 0 && <button type="button" className="btn small" disabled={turn.isPending} onClick={() => turn.mutate(true)}>{t('expUndo')}</button>}
      {turn.isError && <p className="error" role="alert">{t('expError')}</p>}
    </div>
  )
}

/**
 * Лечение капами: «Сейчас капа 7 из 24» и кнопка «Сменил капу». Номер — последняя отметка пациента или осмотр врача
 * (что больше); одна отметка в день, на последней капе кнопки нет.
 */
function TrayLine({ c, t, lang, change }: { c: Card; t: CT; lang: Lang; change: { mutate: () => void; isPending: boolean; isError: boolean } }) {
  const p = c.progress!
  const trays = p.alignerTrays!
  const last = p.stages.length ? p.stages[p.stages.length - 1]!.percent : 0
  const now = Math.min(trays, Math.max(p.trayNow ?? 0, Math.round((last * trays) / 100)))
  const [day] = useState(() => todayIn())
  const today = p.trayChangedOn === day
  return (
    <div className="pa-tray">
      {now > 0 && <p><strong>{t('trayNow', { n: String(now), m: String(trays) })}</strong>{p.trayChangedOn ? <span className="pa-hint"> · {t('traySince', { date: dateYear(lang, p.trayChangedOn) })}</span> : null}</p>}
      {now >= trays ? <p className="pa-hint">{t('trayLast')}</p> : today ? <p className="pa-hint" role="status">{t('trayToday')}</p> : (
        <>
          <button type="button" className="btn" disabled={change.isPending} onClick={() => change.mutate()}>{t('trayButton')}</button>
          <p className="pa-hint">{t('trayHint')}</p>
        </>
      )}
      {change.isError && <p className="error" role="alert">{t('trayError')}</p>}
    </div>
  )
}
