import { lazy, Suspense, useEffect, useRef, useState } from 'react'

import { LineIcon } from '../layout/LineIcon'
import type { Schemas } from '../api/client'
import { ContactLinks } from '../lib/ContactLinks'
import { PlanFormula } from '../medical/PlanFormula'
import { usePatientTeethView } from '../medical/teethView'
import { dateOf, somText } from '../lib/time'
import type { Lang, T } from './i18n'
import { PlanProgress } from './care/PlanProgress'
import { showsProgress } from './care/progress'
import { ShopsLink } from './care/ShopsLink'
import { PlanWorkLegend } from '../medical/PlanWorkLegend'
import { PatientArch, PatientProstheses, PatientViewSwitch } from './PlanArch'
import { patientWork, planWorkTexts } from './planWork'
import { hasWebGL } from '../atlas/webgl'
import { planKind } from '../medical/planKinds'
import { planStory } from '../medical/bigToothText'
import { WhyTreat } from '../medical/WhyTreat'
import { headingOf, type PlanSheet, type SheetGroup } from '../plan/sheet'
import { CareRules, SheetDoctors, SheetFaq, SheetGoals, SheetGroups, SheetNext, SheetWords } from '../plan/SheetBlocks'
import { PlanItemStory } from './PlanItemStory'
import './planView.css'

type Plan = Schemas['PlanOffersPatientPlan']

// 3D-сцена зуба — своим чанком (three.js), только когда пациент открыл «3D: как будем лечить»
const PlanTooth3d = lazy(() => import('./PlanTooth3d'))

/** '2026-12-03' → «03.12.2026». */
const day = (date: string) => date.split('-').reverse().join('.')

/** Момент UTC → «04.11.2026» по Бишкеку. */
const dayOf = (instant: string) => day(dateOf(instant))

/** Зуб, который открыли из списка процедур: `k` растёт с каждым нажатием, `story` — сразу рассказ по шагам в 3D. */
type Jump = { n: number; k: number; story: boolean }

/**
 * План лечения глазами пациента (V140) — тот же понятный лист, что печатает клиника (бэкенд PlanSheet, 2026-12-31), но живой:
 * цели, кто лечит, этапы с «что это и зачем», временем и ценой, «можно / нельзя», частые вопросы и «Следующий шаг» с кнопкой записи.
 * Номер зуба — кнопка: зуб на рисунке, а под ним — что с ним сделаем, в том числе в 3D. Внизу всегда на виду итог и «Согласен»;
 * «Есть вопрос» — клиника перезвонит. Один и тот же вид в Mini App (PatientApp) и на странице по ссылке из WhatsApp
 * (site/PlanPage) — запросы делает тот, кто вставил.
 *
 * @param onBook нет — записаться можно по ссылке клиники (страница плана), если клиника принимает онлайн-запись
 * @param onBookNext лечение идёт (прогресс с сервера) — «Записаться на следующий шаг» с услугой и врачом этапа вместо
 *        «Следующего шага» листа; нет — прогресс без кнопки
 * @param fileUrl PDF планировщика к этапу (V389) обычной ссылкой — на странице по ссылке (секрет плана в адресе файла)
 * @param onFile PDF к этапу через вход Mini App (подпись Telegram в заголовке) — когда ссылкой не открыть
 */
export function PlanView({ plan, t, lang = 'ru', onAgree, onAsk, onBook, onBookNext, busy = false, error, fileUrl, onFile }: {
  plan: Plan
  t: T
  /** Язык листа и «Зачем это нужно» у зуба (тексты — medical/whyText, ru/ky) */
  lang?: Lang
  /** variantId — выбранный вариант, если врач прислал несколько (V254) */
  onAgree: (variantId?: number) => void
  onAsk: () => void
  onBook?: () => void
  onBookNext?: () => void
  busy?: boolean
  error?: string | null
  fileUrl?: (fileId: number) => string
  onFile?: (file: PlanFile) => Promise<void>
}) {
  const sheet = plan.sheet[lang]
  const { labels } = sheet
  const variants = plan.variants ?? []
  const choosing = variants.length > 1 && !plan.agreedAt
  const advised = sheet.variants?.find((v) => v.recommended)?.id
  const [vid, setVid] = useState<number | null>(null)
  // Сначала открыт вариант, который рекомендует врач; не отметил — первый
  const variant = choosing ? variants.find((v) => v.id === (vid ?? advised)) ?? variants[0] : null
  const stages = (variant ? variant.stages : plan.stages) ?? []
  const groups = (variant ? sheet.variants?.find((v) => v.id === variant.id)?.groups : null) ?? sheet.groups
  const total = variant ? variant.totalSom : plan.totalSom
  // Скидка этапов (V257): итог — к оплате; цена до скидки — итог + скидка
  const discount = (variant ? variant.discountSom : plan.discountSom) ?? 0
  const chart = variant ? variant.chart : plan.chart
  const agreed = Boolean(plan.agreedAt)
  const [tooth, setTooth] = useState<number | null>(null)
  const [jump, setJump] = useState<Jump | null>(null)
  const show = (n: number, story = false) => { setTooth(n); setJump((j) => ({ n, story, k: (j?.k ?? 0) + 1 })) }
  const pick = (n: number) => { setJump(null); setTooth((cur) => (cur === n ? null : n)) }
  const drawn = (n: number) => Boolean(chart?.teeth?.some((x) => x.number === n))
  // «Этапы на моём зубе» — только если у зуба есть рассказ по шагам и устройство умеет 3D; иначе — общий ролик
  const toothHas3d = (n: number) => {
    if (!chart || !hasWebGL()) return false
    const kinds = stages.flatMap((st) => (st.items ?? []).filter((i) => i.tooth === n)).map((i) => planKind({ title: i.title, canals: i.canals }))
    if (!kinds.length) return false
    const now = chart.teeth?.find((x) => x.number === n)
    return planStory({ state: now?.state ?? null, surfaces: now?.surfaces ?? null, endo: now?.endo ?? null }, kinds).steps.length > 0
  }
  // Лечение уже идёт — запись на следующий шаг в карточке прогресса
  const nextInProgress = Boolean(onBookNext && showsProgress(plan) && plan.progress?.next)
  const bookUrl = sheet.next?.bookUrl
  const byStage = groups.some((g) => g.kind === 'STAGE')
  const memosOf = (g: SheetGroup) => (g.kind === 'STAGE' ? stages.find((st) => st.stage === g.number)?.memos : null)
  const heading = headingOf(groups, labels)
  const label = (n: number, name?: string | null) => `${t('planVariant', { n })}${name ? ` — ${name}` : ''}`
  return (
    <div className="plan-view by-kind">
      <header className="plan-view-head">
        <h1>{t('planTitle')}</h1>
        {plan.forName && <p className="hint">{t('planFor', { name: plan.forName })}</p>}
        <p className="hint">{plan.clinicName}</p>
        {sheet.summary && <p className="plan-view-summary">{sheet.summary}</p>}
        {(plan.duration || plan.validUntil) && (
          <ul className="plan-view-facts">
            {plan.duration && <li><LineIcon name="clock" size={18} /><span>{t('planDuration', { d: plan.duration })}</span></li>}
            {plan.validUntil && <li><LineIcon name="calendar" size={18} /><span>{t('planValid', { date: day(plan.validUntil) })}</span></li>}
          </ul>
        )}
      </header>
      {choosing && (
        <>
          <p className="plan-view-intro">{t('planVariants')}</p>
          <div className="plan-view-variants" role="tablist" aria-label={t('planVariants')}>
            {variants.map((v) => (
              <button key={v.id} type="button" role="tab" aria-selected={v.id === variant!.id} onClick={() => { setVid(v.id); setTooth(null) }}>
                <span>{label(v.number, v.name)}</span>
                <b className="num">{somText(v.totalSom)}</b>
                {v.discountSom ? <span className="hint small nowrap">{t('planDiscount')} −{somText(v.discountSom)}</span> : null}
                {v.id === advised && <span className="plan-view-advice">{labels.advice}</span>}
              </button>
            ))}
          </div>
          <SheetWords sheet={sheet} />
        </>
      )}
      {plan.chosenNumber != null && <p className="tone-ok plan-view-chosen plan-view-line"><LineIcon name="check" size={18} />{t('planChosen', { v: label(plan.chosenNumber, plan.chosenName) })}</p>}
      <div className={chart?.teeth?.length ? 'plan-view-body has-teeth' : 'plan-view-body'}>
        <div className="plan-view-side">
          <PlanProgress plan={plan} t={t} onBook={onBookNext} busy={busy} />
          <SheetGoals sheet={sheet} />
          <SheetDoctors sheet={sheet} />
          {/* «Что это за лечение» (V390): объяснение простыми словами — врач проверил и сохранил его с «показать пациенту» */}
          {plan.explanation && (
            <section className="plan-view-explain" aria-label={t('planExplain')}>
              <h2>{t('planExplain')}</h2>
              <p>{plan.explanation}</p>
            </section>
          )}
          {chart && <PlanTeeth key={variant?.id ?? 0} chart={chart} stages={stages} t={t} lang={lang} selected={tooth} onSelect={pick} jump={jump} />}
        </div>
        <div className="plan-view-steps">
          <section className="plan-view-groups" aria-label={heading}>
            <h2>{heading}</h2>
            <SheetGroups sheet={sheet} groups={groups} live={{
              noPrice: t('planPriceLater'),
              tooth: (n) => drawn(n) && (
                <button type="button" className="ps-tooth" aria-pressed={tooth === n} aria-label={t('planTooth', { n })} onClick={() => (tooth === n ? pick(n) : show(n))}>{n}</button>
              ),
              row: (row) => <PlanItemStory title={row.title} lang={lang} tooth={row.teeth[0]} onTooth={row.teeth[0] && toothHas3d(row.teeth[0]) ? (n) => show(n, true) : undefined} />,
              group: (g) => (
                <>
                  {g.priority === 'URGENT' && <p className="plan-view-urgent">{t('planUrgentHint')}</p>}
                  <StageNotes care={g.care} memos={memosOf(g)} labels={labels} t={t} />
                </>
              ),
            }} />
          </section>
          {/* Группы срочности — не по этапам: памятки этапов отдельным блоком */}
          {!byStage && <MemosByStage stages={stages} labels={labels} t={t} />}
          {(groups.some((g) => g.care?.length) || stages.some((st) => st.memos?.length)) && (
            <><p className="hint small">{t('planMemoNote')}</p><ShopsLink t={t} lang={lang} small /></>
          )}
          {plan.installments?.length ? <Installments list={plan.installments} t={t} /> : null}
          {plan.files?.length && (fileUrl || onFile) ? <PlanFiles files={plan.files} t={t} many={stages.length > 1} fileUrl={fileUrl} onFile={onFile} /> : null}
          {!nextInProgress && (
            <SheetNext sheet={sheet}>
              {onBook ? <button type="button" className="btn" onClick={onBook}><LineIcon name="calendar" size={18} />{labels.book}</button>
                : bookUrl && <a className="btn" href={bookUrl}><LineIcon name="calendar" size={18} />{labels.book}</a>}
            </SheetNext>
          )}
        </div>
        {/* На компьютере — слева, под зубами: справа этапы бывают длинными */}
        <div className="plan-view-more">
          <SheetFaq sheet={sheet} folded />
          <p className="hint small">{t('planNote')}</p>
          {!agreed && plan.questionAt && <p className="hint plan-view-line" role="status"><LineIcon name="check" size={18} />{t('planAsked')}</p>}
          <div className="plan-view-actions">
            {!agreed && !plan.questionAt && <button type="button" className="btn" disabled={busy} onClick={onAsk}><LineIcon name="chat" size={18} />{t('planAsk')}</button>}
            <ContactLinks className={null} phones={plan.phones} whatsapp={plan.whatsappPhone} texts={{ call: t('call'), whatsapp: t('writeWhatsapp') }} />
          </div>
        </div>
      </div>
      {/* Итог и главное действие вместе; пока план не согласован — всегда на виду внизу экрана (planView.css) */}
      <div className={agreed ? 'plan-view-foot' : 'plan-view-foot is-sticky'}>
        {error && <p className="error" role="alert">{error}</p>}
        {total > 0 && discount > 0 && (
          <div className="plan-view-total plan-view-discount">
            <p>{variant ? t('planVariantTotal') : t('planTotal')}: <s className="num">{somText(total + discount)}</s></p>
            <p>{t('planDiscount')}: <span className="num">−{somText(discount)}</span></p>
            <p>{t('planWithDiscount')}: <b className="num">{somText(total)}</b></p>
          </div>
        )}
        {total > 0 && discount === 0 && <p className="plan-view-total">{variant ? t('planVariantTotal') : t('planTotal')}: <b className="num">{somText(total)}</b></p>}
        {agreed && <p className="tone-ok plan-view-line" role="status"><LineIcon name="check" size={18} />{t('planAgreed', { date: dayOf(plan.agreedAt!) })}</p>}
        {!agreed && (
          <button type="button" className="btn primary" disabled={busy} onClick={() => onAgree(variant?.id)}>
            {variant ? `${t('planChoose')}: ${label(variant.number, variant.name)}` : t('planAgree')}
          </button>
        )}
      </div>
    </div>
  )
}

type Memo = NonNullable<NonNullable<Plan['stages']>[number]['memos']>[number]

/**
 * Под этапом: что можно и чего нельзя после этих работ (лист плана) и памятки о том, о чём лист молчит — консультация,
 * приживление, протез, контроль (бэкенд PlanMemos: коды с сервера, тексты ru/ky здесь). Свёрнуты: пациент открывает, когда
 * нужно; общие, не медицинский совет.
 */
function StageNotes({ care, memos, labels, t }: { care?: SheetGroup['care']; memos?: Memo[] | null; labels: PlanSheet['labels']; t: T }) {
  if (!care?.length && !memos?.length) return null
  return (
    <div className="plan-view-memos">
      {care?.map((c) => (
        <details key={c.title} className="plan-view-memo">
          <summary><LineIcon name="note" size={18} />{c.title}</summary>
          <CareRules care={c} labels={labels} />
        </details>
      ))}
      {memos?.map((m) => (
        <details key={m} className="plan-view-memo">
          <summary><LineIcon name="note" size={18} />{t('planMemo')}: {t(`planMemo${m}`)}</summary>
          <p>{t(`planMemo${m}Text`)}</p>
        </details>
      ))}
    </div>
  )
}

/** Памятки всех этапов одним блоком — когда процедуры показаны группами срочности, а не этапами. */
function MemosByStage({ stages, labels, t }: { stages: NonNullable<Plan['stages']>; labels: PlanSheet['labels']; t: T }) {
  const withMemos = stages.filter((st) => st.memos?.length)
  if (withMemos.length === 0) return null
  const many = stages.length > 1
  return (
    <section className="plan-view-stage" aria-label={t('planMemos')}>
      <h2>{t('planMemos')}</h2>
      {withMemos.map((st) => (
        <div key={st.stage}>
          {many && <h3 className="hint small">{t('planStage', { n: st.stage })}</h3>}
          <StageNotes memos={st.memos} labels={labels} t={t} />
        </div>
      ))}
    </section>
  )
}

type PlanFile = NonNullable<Plan['files']>[number]

/**
 * PDF планировщика к этапам (V389 бэкенда): врач отметил «показать пациенту» — отчёт Blue Sky Plan / coDiagnostiX. Подписи
 * файла нет (в ней бывает имя), только этап, зуб и название этапа — то, что и так есть в плане.
 */
function PlanFiles({ files, t, many, fileUrl, onFile }: {
  files: PlanFile[]; t: T; many: boolean; fileUrl?: (id: number) => string; onFile?: (file: PlanFile) => Promise<void>
}) {
  const [failed, setFailed] = useState(false)
  return (
    <section className="plan-view-stage plan-view-files" aria-label={t('planFiles')}>
      <h2>{t('planFiles')}</h2>
      <ul>
        {files.map((f) => (
          <li key={f.id}>
            <span className="plan-view-file-icon" aria-hidden="true">PDF</span>
            <span className="plan-view-file-name">
              {many && <span className="hint small">{t('planStage', { n: f.stage })} · </span>}
              {f.tooth ? <b>{f.tooth} · </b> : null}{f.title}
            </span>
            {fileUrl ? (
              <a className="btn small" href={fileUrl(f.id)} target="_blank" rel="noreferrer">{t('planFileOpen')}</a>
            ) : (
              <button type="button" className="btn small" onClick={() => { setFailed(false); onFile?.(f).catch(() => setFailed(true)) }}>
                {t('planFileOpen')}
              </button>
            )}
          </li>
        ))}
      </ul>
      {failed && <p className="error small" role="alert">{t('planFileError')}</p>}
    </section>
  )
}

type Installment = NonNullable<Plan['installments']>[number]

/** График платежей (V349 бэкенда): даты и суммы, «оплачено» — с сервера, по кассе клиники. */
function Installments({ list, t }: { list: Installment[]; t: T }) {
  return (
    <section className="plan-view-stage plan-view-installments" aria-label={t('planInstallments')}>
      <h2>{t('planInstallments')}</h2>
      <ul>
        {list.map((i) => (
          <li key={i.number} className={i.paid ? 'paid' : i.overdue ? 'overdue' : undefined}>
            <span><span className="num">{day(i.dueOn)}</span> · <span className={i.paid ? 'tone-ok' : 'hint'}>
              {i.paid ? t('planInstallmentPaid') : i.paidSom > 0 ? t('planInstallmentPartly', { som: somText(i.paidSom) })
                : i.overdue ? t('planInstallmentOverdue') : t('planInstallmentDue')}</span></span>
            <b className="num nowrap">{somText(i.amountSom)}</b>
          </li>
        ))}
      </ul>
      <p className="hint small">{t('planInstallmentsHint')}</p>
    </section>
  )
}

type Item = NonNullable<NonNullable<Plan['stages']>[number]['items']>[number]

/** «· 3 канала» / «· 3 канал» у лечения каналов (V335 бэкенда): сколько каналов в зубе по плану. */
function Canals({ item, t }: { item: Item; t: T }) {
  const n = item.canals
  if (n == null) return null
  const d = n % 10
  const dd = n % 100
  const key = d === 1 && dd !== 11 ? 'planCanalsOne' : d >= 2 && d <= 4 && (dd < 12 || dd > 14) ? 'planCanalsFew' : 'planCanalsMany'
  return <>{` · ${t(key, { n })}`}</>
}

/** Цена процедуры: «цена — на приёме», со скидкой — старая зачёркнута, или просто сумма. */
function Price({ item, t }: { item: Item; t: T }) {
  return (
    <span className="num nowrap">{item.priceSom == null ? <span className="hint">{t('planPriceLater')}</span>
      : item.discountSom ? <><s className="hint">{somText(item.priceSom)}</s> <b>{somText(item.priceSom - item.discountSom)}</b></>
        : somText(item.priceSom)}</span>
  )
}

type Chart = NonNullable<Plan['chart']>

/**
 * Зубы плана рисунком. По умолчанию — «Дуга» ({@link PatientArch}): зубы-картинки сверху, зубы плана — с
 * номером этапа; «Ряды» — та же формула, что на печатном листе ({@link PlanFormula}). Остальную карту сервер не отдаёт —
 * остальные зубы здоровые. Нажал на зуб плана — под рисунком карточка: что по нему в плане (этап, процедура, цена), и его
 * строки подсвечены в списке. Сменный прикус: какие постоянные уже стоят вместо молочных — chart.permanent.
 */
function PlanTeeth({ chart, stages, t, lang, selected, onSelect, jump }: {
  chart: Chart; stages: NonNullable<Plan['stages']>; t: T; lang: Lang; selected: number | null; onSelect: (n: number) => void; jump: Jump | null
}) {
  const [view] = usePatientTeethView()
  const teeth = chart.teeth ?? []
  if (teeth.length === 0) return null
  const stagesOf = new Map(teeth.map((x) => [x.number, x.stages ?? []]))
  const planned = new Set(teeth.map((x) => x.number))
  const charted = [...teeth, ...(chart.permanent ?? []).map((number) => ({ number }))]
  const dentition = chart.dentition ?? 'PERMANENT'
  const many = stages.length > 1
  // Зуб нарисован «каким станет»: коронка, имплант, каналы, пломба — красным цветом плана
  const work = patientWork(stages)
  const workTexts = planWorkTexts(t)
  const extra = (n: number) => (stagesOf.get(n)?.length ? stagesOf.get(n)!.map((st) => t('planChartStages', { n: st })).join(', ') : null)
  return (
    <div className="plan-view-teeth">
      <div className="plan-view-teeth-head">
        <h2>{t('planChart')}</h2>
        <PatientViewSwitch t={t} />
      </div>
      {view === 'arch' ? (
        <section className="plan-chart plan-arch" aria-label={t('planChart')}>
          <PatientArch dentition={dentition} teeth={charted} t={t} selected={selected} onSelect={onSelect} focus={planned}
            hint={t('planArchHint')} prostheses={chart.prostheses}
            info={(n) => {
              const inPlan = planned.has(n)
              const st = stagesOf.get(n) ?? []
              const label = [t('planTooth', { n }), inPlan ? t('planChartPlanned') : null, inPlan ? extra(n) : null].filter(Boolean).join(' · ')
              return { label, planned: inPlan, stage: inPlan && many && st.length ? Math.min(...st) : null, tappable: inPlan, work: work.get(n) }
            }} />
          <PlanWorkLegend work={work} texts={workTexts} />
          {many && (
            <p className="plan-chart-legend">
              <span className="plan-chart-key"><span className="plan-arch-dot" aria-hidden="true">1</span> {t('planArchStage')}</span>
            </p>
          )}
        </section>
      ) : (
        <PlanFormula dentition={dentition} teeth={teeth} chartTeeth={charted} planned={planned}
          selected={selected} onSelect={onSelect} work={work}
          texts={{
            title: t('planChart'),
            planned: t('planChartPlanned'),
            state: (s) => t(`tooth${s}`),
            endo: (e) => t(`tooth${e}`),
            jaws: [t('planChartUpper'), t('planChartLower')],
            extra,
            work: workTexts,
          }} />
      )}
      <PatientProstheses list={chart.prostheses} t={t} />
      {selected != null && planned.has(selected) ? <ToothSteps key={selected} n={selected} jump={jump?.n === selected ? jump : null} now={teeth.find((x) => x.number === selected)} stages={stages} t={t} lang={lang} onClose={() => onSelect(selected)} />
        : <p className="hint small">{view === 'arch' ? t('planArchTap') : t('planChartHint')}</p>}
    </div>
  )
}

/**
 * Карточка зуба под рисунком: что по нему в плане — процедура, этап (если их несколько), цена. Только просмотр.
 * «3D: как будем лечить» (2026-12-17): зуб сейчас → по шагам каким станет (пломба, каналы, коронка, имплант) — нужен WebGL и
 * понятное лечение (у «другого» шагов нет — кнопки нет).
 */
function ToothSteps({ n, now, stages, t, lang, onClose, jump }: {
  jump: Jump | null; n: number; now?: NonNullable<Chart['teeth']>[number]; stages: NonNullable<Plan['stages']>; t: T; lang: Lang; onClose: () => void
}) {
  const many = stages.length > 1
  const items = stages.flatMap((st) => (st.items ?? []).filter((i) => i.tooth === n).map((i) => ({ ...i, stage: st.stage })))
  // Новое нажатие «Этапы на моём зубе» (k вырос) открывает рассказ заново; своё «Скрыть» — до следующего нажатия
  const k = jump?.k ?? 0
  const [manual, setManual] = useState<{ k: number; open: boolean } | null>(null)
  const open3d = manual && manual.k === k ? manual.open : Boolean(jump?.story)
  const setOpen3d = (fn: (o: boolean) => boolean) => setManual({ k, open: fn(open3d) })
  const card = useRef<HTMLElement>(null)
  // Открыли из списка процедур — рисунок и карточка зуба могут быть за краем экрана
  useEffect(() => { if (k > 0) card.current?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' }) }, [k])
  const kinds = items.map((i) => planKind({ title: i.title, canals: i.canals }))
  const story = planStory({ state: now?.state ?? null, surfaces: now?.surfaces ?? null, endo: now?.endo ?? null }, kinds)
  const can3d = story.steps.length > 0 && hasWebGL()
  return (
    <section ref={card} className="plan-view-tooth" aria-label={t('planTooth', { n })} aria-live="polite">
      <div className="plan-view-tooth-head">
        <h3>{t('planTooth', { n })}</h3>
        <button type="button" className="link" onClick={onClose}>{t('planArchClose')}</button>
      </div>
      <ul>
        {items.map((item, i) => (
          <li key={i}>
            <span>{item.title}<Canals item={item} t={t} />{many && <span className="hint small nowrap"> · {t('planChartStages', { n: item.stage })}</span>}</span>
            <Price item={item} t={t} />
          </li>
        ))}
      </ul>
      {/* «Зачем это нужно» (2026-12-17): удаление, каналы, коронка… — частые причины простыми словами, ru/ky */}
      <WhyTreat number={n} kinds={kinds} lang={lang} />
      {can3d && (
        <button type="button" className="plan-view-3d-open" aria-expanded={open3d} onClick={() => setOpen3d((o) => !o)}>
          {open3d ? t('plan3dHide') : t('plan3dOpen')}
        </button>
      )}
      {can3d && open3d && (
        <Suspense fallback={<p className="hint small">{t('plan3dLoading')}</p>}>
          <PlanTooth3d key={n} n={n} look={story.look} steps={story.steps} t={t} lang={lang} />
        </Suspense>
      )}
    </section>
  )
}
