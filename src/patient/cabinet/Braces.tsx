import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { lazy, Suspense, useState } from 'react'

import { api, unwrap, type Schemas } from '../../api/client'
import { todayIn } from '../../lib/time'
import { dateYear, type Lang } from '../i18n'
import { bracesWords } from './bracesText'
import type { CT } from './texts'

type Card = Schemas['MyBracesCard']
type Part = Schemas['PatientBracesPart']

const BracesDialog = lazy(() => import('./BracesDialog').then((m) => ({ default: m.BracesDialog })))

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
 * «Мои брекеты» в кабинете: что стоит сейчас (дуги по челюстям, лигатуры, пружины, резинки) и как менялись дуги. Из журнала
 * ортодонта, только чтение; заметок врача и его имени сервер не отдаёт. Нет журнала — раздела нет.
 */
export function Braces({ t, lang }: { t: CT; lang: Lang }) {
  const braces = useQuery({ queryKey: ['patient-braces'], queryFn: () => unwrap(api.GET('/api/patient/braces')) })
  const cards = braces.data?.cards ?? []
  if (braces.isError) return <p className="cab-small" role="alert">{t('loadError')}</p>
  if (!cards.length) return null
  return (
    <section className="cab-band" id="braces" aria-labelledby="cab-braces">
      <p className="cab-eyebrow">{t('bracesEyebrow')}</p>
      <h2 id="cab-braces">{t('bracesTitle')}</h2>
      <p className="cab-small">{t('bracesHint')}</p>
      <div className="cab-docs">
        {cards.map((c) => <BracesCard key={c.patientId} c={c} many={cards.length > 1} t={t} lang={lang} />)}
      </div>
    </section>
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
    <article className="cab-glass cab-doc cab-braces">
      <span className="cab-card-icon" aria-hidden="true">🦷</span>
      <div className="cab-doc-body">
        {many && <h3>{c.clinicName}</h3>}
        {c.active.length === 0 ? <p className="cab-muted">{t('bracesNone')}</p> : (
          <ul className="cab-braces-list">
            {c.active.map((p, i) => {
              const days = Math.max(0, Math.floor((now - Date.parse(`${p.placedOn}T00:00:00+06:00`)) / DAY))
              return (
                <li key={i}>
                  <strong>{p.jaw ? `${w.jaw[p.jaw]}: ` : ''}{partTitle(p, lang)}</strong>
                  {partNote(p, lang) && <span className="cab-small">{partNote(p, lang)}</span>}
                  <span className="cab-small">{t('bracesSince', { date: dateYear(lang, p.placedOn) })} · {w.days(days)}</span>
                </li>
              )
            })}
          </ul>
        )}
        {c.progress?.alignerTrays ? <TrayLine c={c} t={t} lang={lang} change={change} /> : null}
        {wireDue && <p className="cab-braces-due" role="status">{t('bracesDue')}</p>}
        {changes > 0 && <p className="cab-small">{t('bracesChanges', { n: String(changes) })}</p>}
        {c.progress && (
          <>
            <button type="button" className="btn primary" onClick={() => setOpen3d(true)}><span aria-hidden="true">🦷 </span>{t('bracesView3d')}</button>
            {open3d && (
              <Suspense fallback={null}>
                <BracesDialog progress={c.progress} active={c.active} t={t} lang={lang} onClose={() => setOpen3d(false)} />
              </Suspense>
            )}
          </>
        )}
      </div>
    </article>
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
    <div className="cab-tray">
      {now > 0 && <p><strong>{t('trayNow', { n: String(now), m: String(trays) })}</strong>{p.trayChangedOn ? <span className="cab-small"> · {t('traySince', { date: dateYear(lang, p.trayChangedOn) })}</span> : null}</p>}
      {now >= trays ? <p className="cab-small">{t('trayLast')}</p> : today ? <p className="cab-small" role="status">{t('trayToday')}</p> : (
        <>
          <button type="button" className="btn" disabled={change.isPending} onClick={() => change.mutate()}>{t('trayButton')}</button>
          <p className="cab-small">{t('trayHint')}</p>
        </>
      )}
      {change.isError && <p className="error" role="alert">{t('trayError')}</p>}
    </div>
  )
}
