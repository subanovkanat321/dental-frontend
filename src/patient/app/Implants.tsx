import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'

import { api, unwrap, type Schemas } from '../../api/client'
import { ImplantArt } from '../../implants/ImplantArt'
import { daysBetween, sizeText } from '../../implants/text'
import { Capsule } from '../../layout/Capsule'
import { LineIcon } from '../../layout/LineIcon'
import { copyText } from '../../lib/clipboard'
import { todayIn } from '../../lib/time'
import type { CT } from '../cabinet/texts'
import { dateYear, whenAt } from '../i18n'
import { useInClinic, useSmile } from './data'
import { errorText, type Ctx } from './model'
import { callName } from './names'
import { PaCard } from './ui'
import { lower } from './when'

type Item = Schemas['MyImplantsItem']
type Card = Schemas['MyImplantsCard']

/** Подошёл срок, который врач назначил на приживление, а коронки ещё нет. */
const isDue = (i: Item): boolean => !i.crownedOn && i.crownFrom != null && i.crownFrom <= todayIn()

/**
 * «Мои импланты» — паспорт импланта в телефоне: система, размер и партия, что уже сделано и с какого дня можно ставить коронку.
 * Свои и ребёнка без своего Telegram, во всех клиниках (отбирает сервер). Срок подошёл — «Записаться» тут же, в клинику, где
 * имплант ставили (кнопка одна, сколько бы имплантов ни ждало); уже записаны — видно, на когда. Имплантов нет — карточки нет.
 */
export function Implants({ ctx, t }: { ctx: Ctx; t: CT }) {
  const mine = useQuery({ queryKey: ['patient-implants'], queryFn: () => unwrap(api.GET('/api/patient/implants')) })
  const clinics = useSmile().data?.clinics
  const open = useInClinic(ctx)
  const cards = (mine.data?.cards ?? []).filter((c) => c.items.length > 0)
  if (!cards.length) return null
  return (
    <PaCard title={t('implantTitle')} icon="implant" tone="treatment" hint={t('implantHint')} className="pa-implants">
      <ul className="pa-strip">
        {cards.flatMap((card) => {
          const clinic = clinics?.find((c) => c.clinicId === card.clinicId)
          const booked = clinic?.upcoming?.find((u) => (card.patientName ? u.patientName === card.patientName : u.self))?.startAt
          const book = clinic && (clinic.canBook || clinic.current)
            ? () => open.mutate({ clinicId: card.clinicId, here: clinic.current, to: { name: 'book', forName: card.patientName ?? undefined } }) : undefined
          const first = booked ? undefined : card.items.find(isDue)
          return card.items.map((i) => <Implant key={`${card.patientId}-${i.tooth}`} ctx={ctx} i={i} card={card} t={t} booked={booked} busy={open.isPending} onBook={i === first ? book : undefined} />)
        })}
      </ul>
      {open.error && <p className="error" role="alert">{errorText(ctx.t, open.error, ctx.me.clinicContact)}</p>}
    </PaCard>
  )
}

/**
 * @param booked ближайшая запись этого человека в этой клинике; нет — не записан
 * @param onBook записаться; нет — записываться рано, кнопка уже у соседнего импланта или в клинику нельзя записаться самому
 */
function Implant({ ctx, i, card, t, booked, busy, onBook }: { ctx: Ctx; i: Item; card: Card; t: CT; booked?: string; busy: boolean; onBook?: () => void }) {
  const { lang } = ctx
  const [copied, setCopied] = useState(false)
  const today = todayIn()
  const due = isDue(i)
  const total = i.crownFrom ? daysBetween(i.placedOn, i.crownFrom) : 0
  const passed = Math.max(0, Math.min(total, daysBetween(i.placedOn, today)))
  const waiting = !i.crownedOn && !due && total > 0
  const tooth = t('warrantyTooth', { tooth: i.tooth })
  const facts = ([
    [t('implantSize'), sizeText(i.diameterMm, i.lengthMm)], [t('implantPlatform'), i.platform], [t('implantRef'), i.article], [t('implantLot'), i.lot],
    [t('implantDoctor'), i.doctorName], [t('implantCrown'), i.crown],
  ] as const).filter(([, v]) => v)
  const copy = () => {
    const lines = [`${i.system}, ${tooth}`, ...facts.map(([k, v]) => `${k}: ${v}`), t('implantPlaced', { date: dateYear(lang, i.placedOn) }), card.clinicName]
    void copyText(lines.join('\n')).then(setCopied)
  }
  return (
    <li>
      <ImplantArt tooth={i.tooth} stage={i.crownedOn ? 'CROWNED' : 'PLACED'} diameterMm={i.diameterMm} lengthMm={i.lengthMm} />
      <div className="pa-row-text">
        <strong>{i.system} · {tooth}</strong>
        <span className="pa-hint">{[card.patientName && callName(card.patientName), card.clinicName, t('implantPlaced', { date: dateYear(lang, i.placedOn) })].filter(Boolean).join(' · ')}</span>
        <span className="pa-visit-tags">
          {i.crownedOn ? <span className="pa-tag is-ok">{t('implantCrowned', { date: dateYear(lang, i.crownedOn) })}</span>
            : due ? <span className="pa-tag is-wait">{t(booked ? 'implantDueBooked' : 'implantDue')}</span>
              : i.crownFrom && <span className="pa-tag">{t('implantFrom', { date: dateYear(lang, i.crownFrom) })}</span>}
          {due && booked && <span className="pa-tag is-ok"><LineIcon name="calendar" size={14} />{ctx.t('smileBooked', { when: lower(whenAt(lang, booked)) })}</span>}
        </span>
        {waiting && (
          <span className="pa-implant-heal">
            <Capsule size="sm" percent={(passed / total) * 100} now={passed} max={total} label={`${t('implantHealing')}: ${t('implantDays', { passed, total })}`} />
            <span className="pa-hint">{t('implantDays', { passed, total })}</span>
          </span>
        )}
        <dl className="pa-implant-facts">{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
        <span className="pa-implant-act">
          {onBook && <button type="button" className="btn small primary" disabled={busy} onClick={onBook}>{ctx.t('smileBook')}</button>}
          <button type="button" className="btn small" onClick={copy}>{copied ? t('implantCopied') : t('implantCopy')}</button>
        </span>
      </div>
    </li>
  )
}
