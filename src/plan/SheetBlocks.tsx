import type { CSSProperties, ReactNode } from 'react'

import { DoctorAvatar } from '../lib/DoctorAvatar'
import { somText } from '../lib/time'
import { fill, kindOf, type PlanSheet, type SheetGroup, type SheetRow } from './sheet'
import './planSheet.css'

/**
 * Блоки листа «План лечения» — одни и те же на печати, в картинке, на странице по ссылке и в приложении пациента: отличается
 * только оформление (planSheet.css: `.ps` — лист, `.plan-view` — экран пациента). Цвет строки и плашки зуба — по виду работы
 * (`data-kind`, toothGlyph.css), и он никогда не один: рядом название и номер.
 */

/** «Над чем работаем» — цели лечения простыми словами. */
export function SheetGoals({ sheet }: { sheet: PlanSheet }) {
  if (!sheet.goals.length) return null
  return (
    <section className="ps-goals" aria-label={sheet.labels.goals}>
      <h2>{sheet.labels.goals}</h2>
      <ul>{sheet.goals.map((goal) => <li key={goal}><Tick />{goal}</li>)}</ul>
    </section>
  )
}

/** «Вас лечит»: фото, специальность, опыт и оценка; врачей несколько — кто какие этапы ведёт. */
export function SheetDoctors({ sheet }: { sheet: PlanSheet }) {
  const { doctors, labels } = sheet
  if (!doctors.length) return null
  const many = doctors.length > 1
  const title = many ? labels.doctors : labels.doctor
  return (
    <section className="ps-doctors" aria-label={title}>
      <p className="ps-dim">{title}</p>
      {doctors.map((d) => (
        <div key={d.id} className="ps-doctor">
          <DoctorAvatar doc={{ id: d.id, fullName: d.name, photoUrl: d.photoUrl, artGender: d.artGender }} />
          <div>
            <b>{d.name}</b>
            <span className="ps-dim">
              {[d.specialty, d.experience, many ? d.role : null].filter(Boolean).join(' · ')}
              {d.rating != null && <span className="ps-rating"> ★ {d.rating.toLocaleString('ru-RU')}</span>}
            </span>
            {!many && d.about && <span className="ps-dim ps-about">{d.about}</span>}
          </div>
        </div>
      ))}
    </section>
  )
}

/**
 * Этапы (зубы, срочность) с процедурами: заголовок по содержанию, сколько времени и визитов, что это и зачем, цены.
 *
 * @param live что добавить на экране пациента: номер зуба кнопкой, «Как это делают — в 3D» у процедуры, памятки под этапом, что писать
 *   вместо неназванной цены
 */
export function SheetGroups({ sheet, groups, heading: H = 'h3', live = {} }: {
  sheet: PlanSheet; groups: readonly SheetGroup[]; heading?: 'h2' | 'h3' | 'h4'; live?: LiveRows
}) {
  // Этап один — номер ни к чему
  const numbered = groups.length > 1 || groups[0]?.kind !== 'STAGE'
  return (
    <ol className="ps-groups" data-single={numbered ? undefined : ''}>
      {groups.map((g, i) => (
        <li key={i} className="ps-group" data-by={g.kind} data-priority={g.priority} data-done={g.done || undefined}>
          <div className="ps-group-head">
            {numbered && <span className="ps-mark" aria-hidden="true">{mark(g)}</span>}
            <H>{g.title}</H>
            {g.totalSom ? <b className="ps-som">{somText(g.totalSom)}</b> : null}
            <GroupFacts group={g} />
          </div>
          <ul>
            {g.rows.map((row, k) => <Row key={k} sheet={sheet} row={row} live={live} />)}
          </ul>
          {live.group?.(g)}
        </li>
      ))}
    </ol>
  )
}

type LiveRows = { tooth?: (n: number) => ReactNode; row?: (row: SheetRow) => ReactNode; group?: (group: SheetGroup) => ReactNode; noPrice?: string }

/** «около 2 часов», «1–2 визита», «приживление 3–6 месяцев», «до 8 января», «Терапевтова А.» — что известно об этапе. */
function GroupFacts({ group: g }: { group: SheetGroup }) {
  const facts = [g.time, g.visits, g.healing, g.due, g.doctors].filter(Boolean)
  return facts.length ? <p className="ps-facts">{facts.map((f) => <span key={f}>{f}</span>)}</p> : null
}

/** Номер этапа или зуба; одинаковые зубы одной группой — «×3»; «Вся полость рта» и срочность — без номера. */
const mark = (g: SheetGroup) => g.number ?? (g.kind === 'TOOTH' && (g.rows[0]?.teeth.length ?? 0) > 1 ? `×${g.rows[0]!.teeth.length}` : '')

function Row({ sheet, row, live }: { sheet: PlanSheet; row: SheetRow; live: LiveRows }) {
  return (
    <li className="ps-row" data-kind={kindOf(row.work)} data-done={row.doneOn ? '' : undefined}>
      <span className="ps-name">
        {row.title}{row.canals && <span className="ps-dim"> · {row.canals}</span>}
        {row.teeth.map((n) => <span key={n}>{' '}{live.tooth?.(n) || <span className="ps-tooth">{n}</span>}</span>)}
        {row.stage != null && <span className="ps-dim"> · {fill(sheet.labels.stage, row.stage).toLowerCase()}</span>}
        {row.doneOn && <span className="ps-done"> <Tick /> {sheet.labels.done?.toLowerCase()} {row.doneOn.split('-').reverse().join('.')}</span>}
      </span>
      {row.totalSom == null ? live.noPrice && !row.doneOn && <span className="ps-price ps-dim">{live.noPrice}</span> : (
        <span className="ps-price">
          {somText(row.totalSom)}
          {row.count > 1 && row.eachSom != null && <span className="ps-dim">{row.eachSom.toLocaleString('ru-RU')} × {row.count}</span>}
          {row.fullSom != null && <s className="ps-dim">{somText(row.fullSom)}</s>}
        </span>
      )}
      {row.why && <span className="ps-why">{row.why}</span>}
      {live.row?.(row)}
    </li>
  )
}

/** Варианты лечения рядом: цена, что входит, «Рекомендует врач»; ниже — чем материалы и способы отличаются. */
export function SheetVariants({ sheet }: { sheet: PlanSheet }) {
  const variants = sheet.variants ?? []
  const advised = variants.some((v) => v.recommended)
  return (
    <section className="ps-variants" aria-label={sheet.labels.variants}>
      <h2>{sheet.labels.variants}</h2>
      <div className="ps-variant-list" style={{ '--n': Math.min(3, variants.length) } as CSSProperties}>
        {variants.map((v) => (
          <article key={v.number} className="ps-variant" data-recommended={v.recommended || undefined} aria-label={v.label}>
            <h3>{v.label}</h3>
            {v.totalSom ? <p className="ps-variant-som">{somText(v.totalSom)}{v.fullSom != null && <s className="ps-dim">{somText(v.fullSom)}</s>}</p> : null}
            {advised && <p className="ps-advice">{v.recommended ? <span>{sheet.labels.advice}</span> : null}</p>}
            <SheetGroups sheet={sheet} groups={v.groups} heading="h4" />
          </article>
        ))}
      </div>
    </section>
  )
}

/** «Простыми словами»: что значат работы вариантов. */
export function SheetWords({ sheet }: { sheet: PlanSheet }) {
  if (!sheet.words?.length) return null
  return (
    <section className="ps-words" aria-label={sheet.labels.words}>
      <h2>{sheet.labels.words}</h2>
      <ul>{sheet.words.map((w) => <li key={w.work}><b>{w.name}</b> — {w.text}</li>)}</ul>
    </section>
  )
}

/** Итог: сколько всего, скидка, сколько осталось и как сумма делится по этапам; график платежей и долг — если есть. */
export function SheetMoney({ sheet }: { sheet: PlanSheet }) {
  const { money, labels } = sheet
  if (!money) return null
  const parts = sheet.groups.filter((g) => g.kind === 'STAGE' && g.totalSom)
  const sum = parts.reduce((all, g) => all + g.totalSom!, 0)
  const bars = parts.length > 1
  return (
    <section className="ps-money" aria-label={labels.total}>
      <div className="ps-money-parts">
        {bars ? (
          <>
            <p className="ps-dim">{labels.byStages}</p>
            <ul className="ps-bars">
              {parts.map((g) => (
                <li key={g.number} style={{ '--part': g.totalSom } as CSSProperties} data-done={g.done || undefined}>
                  {/* Под узкой полоской сумма не помещается: она есть у самого этапа */}
                  <i aria-hidden="true" /><span className="ps-dim">{g.number}{g.totalSom! / sum > .16 && ` · ${g.totalSom!.toLocaleString('ru-RU')}`}</span>
                </li>
              ))}
            </ul>
          </>
        ) : null}
        {money.schedule && <p className="ps-dim">{money.schedule}</p>}
        {money.debtSom ? <p><b>{labels.debt}: {somText(money.debtSom)}</b></p> : null}
      </div>
      <div className="ps-money-total">
        <p className="ps-total">{labels.total} <b>{somText(money.totalSom)}</b></p>
        {money.fullSom != null && <p className="ps-dim">{labels.full} {somText(money.fullSom)}, {labels.discount} −{somText(money.fullSom - money.totalSom)}</p>}
        {money.leftSom !== money.totalSom && <p className="ps-dim">{labels.left}: {somText(money.leftSom)}</p>}
      </div>
    </section>
  )
}

/** Частые вопросы; `folded` — у пациента: ответ по нажатию. */
export function SheetFaq({ sheet, folded = false }: { sheet: PlanSheet; folded?: boolean }) {
  if (!sheet.faq.length) return null
  return (
    <section className="ps-faq" aria-label={sheet.labels.faq}>
      <h2>{sheet.labels.faq}</h2>
      {sheet.faq.map((f) => (folded
        ? <details key={f.question}><summary>{f.question}</summary><p>{f.answer}</p></details>
        : <div key={f.question}><b>{f.question}</b><p>{f.answer}</p></div>))}
    </section>
  )
}

/** «После пломбы»: что можно и чего нельзя — на бумаге общим списком, у пациента — под своим этапом (CareRules). */
export function SheetCare({ sheet }: { sheet: PlanSheet }) {
  if (!sheet.care.length) return null
  return (
    <div className="ps-care">
      {sheet.care.map((c) => <section key={c.title} aria-label={c.title}><h2>{c.title}</h2><CareRules care={c} labels={sheet.labels} /></section>)}
    </div>
  )
}

export function CareRules({ care, labels }: { care: PlanSheet['care'][number]; labels: PlanSheet['labels'] }) {
  return (
    <ul className="ps-rules">
      {care.can.map((x) => <li key={x}><Tick /><span className="sr-only">{labels.can}: </span>{x}</li>)}
      {care.cannot.map((x) => <li key={x}><Cross /><span className="sr-only">{labels.cannot}: </span>{x}</li>)}
    </ul>
  )
}

/** «Следующий шаг»: на какой этап записаться; `contacts` и `children` — телефон и QR-код на бумаге, живая кнопка у пациента. */
export function SheetNext({ sheet, contacts, children }: { sheet: PlanSheet; contacts?: ReactNode; children?: ReactNode }) {
  const { next, labels } = sheet
  if (!next) return null
  return (
    <section className="ps-next" aria-label={labels.next}>
      <div>
        <p className="ps-next-label">{labels.next}</p>
        <p className="ps-next-title">{next.invite}{next.title ? `: ${next.title}` : ''}</p>
        {next.facts && <p>{next.facts}</p>}
        {contacts}
      </div>
      {children}
    </section>
  )
}

const Tick = () => <svg className="ps-tick" viewBox="0 0 12 12" aria-hidden="true" focusable="false"><path d="M1.8 6.4l2.8 2.9 5.6-6.4" /></svg>
const Cross = () => <svg className="ps-cross" viewBox="0 0 12 12" aria-hidden="true" focusable="false"><path d="M2.6 2.6l6.8 6.8M9.4 2.6L2.6 9.4" /></svg>
