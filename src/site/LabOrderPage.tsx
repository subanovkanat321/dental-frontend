import { useEffect, useState } from 'react'

import type { Schemas } from '../api/client'
import { addDays, dateOf, formatPhone, somText, timeOf, todayIn } from '../lib/time'
import { LabBoard } from './LabBoard'
import { LabCabinet } from './LabCabinet'
import { LangSwitch } from './LangSwitch'
import { linkDayText as dayText, translator, type LinkLang } from './linkPage'
import { getJson, patchJson, useSiteLang } from './web'
import { boardToken, xrayToken } from './xrayToken'

type Page = Schemas['LabLinkViewsPage']
type Status = 'ACCEPTED' | 'IN_WORK' | 'FITTING_READY' | 'DONE' | 'SHIPPED'

const STATUSES: Status[] = ['ACCEPTED', 'IN_WORK', 'FITTING_READY', 'DONE', 'SHIPPED']

/** Тексты страницы лаборатории — свои, как у страницы поставщика: страница отдельная и лёгкая. */
const TEXTS = {
  ru: {
    rework: 'Вернули на переделку',
    all: 'Все наряды', order: 'Наряд № {n}', from: 'от {date}', call: 'Позвонить в клинику', doctor: 'Врач', callDoctor: 'Позвонить врачу',
    work: 'Работа', patient: 'Пациент', teeth: 'Зубы (FDI)', material: 'Материал', shade: 'Цвет (VITA)', due: 'Срок клиники',
    fitting: 'Примерка', clinicNote: 'Комментарий клиники', wholeJaw: 'на всю челюсть', works: 'Работы', quantity: 'Количество', pcs: 'шт.',
    status: 'Статус работы', ACCEPTED: 'Принят', IN_WORK: 'В работе', FITTING_READY: 'Готово к примерке', DONE: 'Готово',
    SHIPPED: 'Отправлено / передано', noStatus: 'Отметьте, что наряд принят',
    labDue: 'Срок готовности', tomorrow: 'Завтра', in3: 'Через 3 дня', otherDay: 'Другая дата', price: 'Сумма за работу, сом',
    optional: 'необязательно', comment: 'Ваш комментарий клинике', commentHint: 'Например: «нужен новый слепок»',
    save: 'Сохранить', saved: 'Сохранено — клиника видит.', updated: 'Последнее изменение: {when}',
    cancelled: 'Заказ отменён клиникой', cancelledHint: 'Работу делать не нужно. Вопросы — позвоните в клинику.',
    fitted: 'Клиника установила работу пациенту. Спасибо!',
    gone: 'Ссылка устарела — попросите клинику прислать наряд снова.', offline: 'Нет связи с интернетом — попробуйте ещё раз.',
    privacy: 'Данных пациента здесь нет — только код наряда.', promo: 'Принимайте наряды клиник в Tish — бесплатно',
  },
  ky: {
    rework: 'Кайра жасоого кайтарылды',
    all: 'Бардык наряддар', order: 'Наряд № {n}', from: '{date}', call: 'Клиникага чалуу', doctor: 'Дарыгер', callDoctor: 'Дарыгерге чалуу',
    work: 'Иш', patient: 'Бейтап', teeth: 'Тиштер (FDI)', material: 'Материал', shade: 'Түсү (VITA)', due: 'Клиниканын мөөнөтү',
    fitting: 'Ченөө', clinicNote: 'Клиниканын комментарийи', wholeJaw: 'бүт жаак', works: 'Иштер', quantity: 'Саны', pcs: 'даана',
    status: 'Иштин абалы', ACCEPTED: 'Кабыл алынды', IN_WORK: 'Иштелүүдө', FITTING_READY: 'Ченөөгө даяр', DONE: 'Даяр',
    SHIPPED: 'Жөнөтүлдү / берилди', noStatus: 'Нарядды кабыл алганыңызды белгилеңиз',
    labDue: 'Даяр болуу мөөнөтү', tomorrow: 'Эртең', in3: '3 күндөн кийин', otherDay: 'Башка күн', price: 'Иштин баасы, сом',
    optional: 'милдеттүү эмес', comment: 'Клиникага комментарийиңиз', commentHint: 'Мисалы: «жаңы калып керек»',
    save: 'Сактоо', saved: 'Сакталды — клиника көрөт.', updated: 'Акыркы өзгөртүү: {when}',
    cancelled: 'Клиника буйрутманы жокко чыгарды', cancelledHint: 'Ишти жасоонун кереги жок. Суроолор болсо — клиникага чалыңыз.',
    fitted: 'Клиника ишти бейтапка орнотту. Рахмат!',
    gone: 'Шилтеменин мөөнөтү бүттү — клиникадан нарядды кайра жөнөтүүнү сураныңыз.', offline: 'Интернет жок — кайра аракет кылыңыз.',
    privacy: 'Бул жерде бейтаптын маалыматы жок — наряддын коду гана.', promo: 'Клиникалардын наряддарын Tish’те бекер кабыл алыңыз',
  },
} as const

const t = (lang: LinkLang) => translator<keyof (typeof TEXTS)['ru']>(TEXTS, lang)

/**
 * Наряд клиники для зубной лаборатории по ссылке из WhatsApp (V338 бэкенда): /l#<секрет>. Без входа — техники открывают
 * с телефона. Видно: клиника, адрес, телефон клиники, врач (и его телефон, если клиника указала), номер и дата, пациент —
 * ТОЛЬКО код наряда «П-0012» (и «Ж, 40–50», если клиника вписала), работа, зубы по FDI, материал, цвет, срок, примерка и
 * комментарий клиники. Отметить: статус (сохраняется сразу), свой срок готовности, сумму за работу и комментарий
 * («Сохранить»). Работу и сроки клиники лаборатория не меняет. Отменённый клиникой — «Заказ отменён клиникой»;
 * установленная работа — только чтение. Поля 44–48px и шрифт 16px — как у страницы поставщика (стили supplier-*).
 */
export function LabOrderPage() {
  // Вкладка /l уже открыта, а техник вставил в неё новую ссылку: меняется только «#…», страница сама не перезагружается
  const [hash, setHash] = useState(window.location.hash)
  useEffect(() => {
    const changed = () => setHash(window.location.hash)
    window.addEventListener('hashchange', changed)
    return () => window.removeEventListener('hashchange', changed)
  }, [])
  const board = boardToken(hash)
  const token = xrayToken(hash)
  if (!hash) return <LabCabinet />
  return board ? <LabBoard key={board} token={board} /> : <LabOrder key={hash} path={token && `/web/l/${token}`} />
}

/** Один наряд: по своей ссылке или из списка лаборатории (onBack). path — адрес данных; null — ссылка битая. */
export function LabOrder({ path, onBack }: { path: string | null; onBack?: () => void }) {
  const [lang, setLang] = useSiteLang()
  const tr = t(lang)
  const [page, setPage] = useState<Page | null>(null)
  const [state, setState] = useState<'loading' | 'ok' | 'gone' | 'offline'>(path ? 'loading' : 'gone')
  const [due, setDue] = useState('')
  const [price, setPrice] = useState('')
  const [comment, setComment] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)

  const take = (data: Page) => {
    setPage(data)
    setDue(data.labDueOn ?? '')
    setPrice(data.priceSom == null ? '' : String(data.priceSom))
    setComment(data.comment ?? '')
  }

  useEffect(() => {
    if (!path) return
    void getJson<Page>(path).then(({ status, data }) => {
      if (data) take(data)
      setState(data ? 'ok' : status === 0 ? 'offline' : 'gone')
    })
  }, [path])

  useEffect(() => {
    if (page) document.title = `${tr('order', { n: page.number })} — ${page.clinicName}`
  }, [page, lang]) // eslint-disable-line react-hooks/exhaustive-deps

  const priceValue = price.trim() === '' ? null : Number(price)
  const valid = priceValue == null || (Number.isInteger(priceValue) && priceValue >= 0)

  const save = async (status?: Status) => {
    if (!page || !path || !valid) return
    setBusy(true)
    setError(null)
    setSaved(false)
    const { status: code, data, problem } = await patchJson<Page>(path, {
      status: status ?? null, dueOn: due || null, priceSom: priceValue, comment: comment.trim() || null,
    })
    setBusy(false)
    if (data) {
      take(data)
      setSaved(true)
      return
    }
    if (code === 404) return setState('gone')
    if (code === 409 && problem?.code === 'lab-closed') {
      const fresh = await getJson<Page>(path)
      if (fresh.data) take(fresh.data)
      return
    }
    setError(code === 0 ? tr('offline') : problem?.errors?.[0]?.message ?? problem?.detail ?? tr('offline'))
  }

  const today = todayIn()
  const open = page?.state === 'OPEN'
  const works = page?.works ?? []
  const row = (label: string, value: string | null | undefined) => value
    ? <p className="lab-order-row"><span className="hint">{label}:</span> <strong>{value}</strong></p>
    : null

  return (
    <main className="site-page supplier-order lab-order">
      <LangSwitch lang={lang} onChange={setLang} />
      {onBack && <button type="button" className="btn lab-order-back" onClick={onBack}>← {tr('all')}</button>}
      {state === 'loading' && <p className="hint">…</p>}
      {state === 'gone' && <p role="alert">{tr('gone')}</p>}
      {state === 'offline' && <p role="alert">{tr('offline')}</p>}
      {state === 'ok' && page && (
        <>
          <header className="supplier-head">
            <p className="supplier-clinic">{page.clinicName}</p>
            <h1>
              {tr('order', { n: page.number })}{' '}
              {page.sentOn && <span className="hint">{tr('from', { date: dayText(lang, page.sentOn) })}</span>}
            </h1>
            {page.clinicAddress && <p className="hint">{page.clinicAddress}</p>}
            {page.doctorName && <p><span className="hint">{tr('doctor')}:</span> {page.doctorName}</p>}
            <div className="lab-order-calls">
              {page.clinicPhone && (
                <a className="btn supplier-call" href={`tel:+${page.clinicPhone}`}>📞 {tr('call')} · <span className="num">{formatPhone(page.clinicPhone)}</span></a>
              )}
              {page.doctorPhone && (
                <a className="btn supplier-call" href={`tel:+${page.doctorPhone}`}>📞 {tr('callDoctor')} · <span className="num">{formatPhone(page.doctorPhone)}</span></a>
              )}
            </div>
          </header>

          {page.state === 'CANCELLED' && (
            <section className="supplier-card supplier-closed" role="status">
              <h2>{tr('cancelled')}</h2>
              <p>{tr('cancelledHint')}</p>
            </section>
          )}
          {page.state === 'FITTED' && <p className="supplier-card supplier-done" role="status">{tr('fitted')}</p>}

          {page.state !== 'CANCELLED' && (
            <>
              {page.rework && (
                <section className="supplier-card supplier-closed" role="status">
                  <h2>🔁 {tr('rework')}</h2>
                  {page.reworkReason && <p className="supplier-comment">{page.reworkReason}</p>}
                </section>
              )}
              <section className="supplier-card" aria-labelledby="lab-work">
                {/* Несколько работ в наряде (V339) — списком: у каждой зубы, количество, материал, цвет */}
                <h2 id="lab-work">{works.length > 1 ? `${tr('works')}: ${works.length}` : `${tr('work')}: ${page.work}`}</h2>
                {row(tr('patient'), page.patientCode && `${page.patientCode}${page.patientHint ? ` · ${page.patientHint}` : ''}`)}
                {works.length > 1 ? (
                  <ol className="lab-order-works">
                    {works.map((w, i) => (
                      <li key={i}>
                        <strong>{w.work}</strong>
                        <span>{tr('teeth')}: {w.teeth ?? tr('wholeJaw')}</span>
                        {w.quantity != null && <span>{tr('quantity')}: {w.quantity} {tr('pcs')}</span>}
                        {w.material && <span>{tr('material')}: {w.material}</span>}
                        {w.shade && <span>{tr('shade')}: {w.shade}</span>}
                      </li>
                    ))}
                  </ol>
                ) : (
                  <>
                    {row(tr('teeth'), page.teeth ?? tr('wholeJaw'))}
                    {row(tr('quantity'), works[0]?.quantity != null ? `${works[0].quantity} ${tr('pcs')}` : null)}
                    {row(tr('material'), page.material)}
                    {row(tr('shade'), page.shade)}
                  </>
                )}
                {row(tr('due'), page.dueOn && dayText(lang, page.dueOn))}
                {page.fittings.map((f) => (
                  <p key={f} className="lab-order-row"><span className="hint">{tr('fitting')}:</span> <strong>{dayText(lang, dateOf(f))}, {timeOf(f)}</strong></p>
                ))}
                <p className="hint small">{tr('privacy')}</p>
              </section>

              {page.note && (
                <section className="supplier-card supplier-note" aria-label={tr('clinicNote')}>
                  <h2>{tr('clinicNote')}</h2>
                  <p>{page.note}</p>
                </section>
              )}

              {open && (
                <section className="supplier-card" aria-labelledby="lab-status">
                  <h2 id="lab-status">{tr('status')}</h2>
                  <div className="lab-order-statuses" role="group" aria-label={tr('status')}>
                    {STATUSES.map((s) => (
                      <button key={s} type="button" className="btn" aria-pressed={page.status === s} disabled={busy || !valid}
                        onClick={() => void save(s)}>{tr(s)}</button>
                    ))}
                  </div>
                  {!page.status && <p className="hint">{tr('noStatus')}</p>}
                </section>
              )}
              {!open && page.status && <p><span className="supplier-badge">{tr(page.status as Status)}</span></p>}

              {open ? (
                <section className="supplier-card" aria-label={tr('labDue')}>
                  <h2>{tr('labDue')}</h2>
                  <div className="supplier-days" role="group" aria-label={tr('labDue')}>
                    <button type="button" className="btn" aria-pressed={due === addDays(today, 1)} onClick={() => setDue(addDays(today, 1))}>{tr('tomorrow')}</button>
                    <button type="button" className="btn" aria-pressed={due === addDays(today, 3)} onClick={() => setDue(addDays(today, 3))}>{tr('in3')}</button>
                    <label className="field supplier-date">
                      <span className="sr-only">{tr('otherDay')}</span>
                      <input type="date" min={today} value={due} aria-label={tr('otherDay')} onChange={(e) => setDue(e.target.value)} />
                    </label>
                  </div>
                  <label className="field">
                    <span>{tr('price')}</span>
                    <input type="number" min={0} step={1} inputMode="numeric" value={price} placeholder={tr('optional')} onChange={(e) => setPrice(e.target.value)} />
                  </label>
                  <label className="field">
                    <span>{tr('comment')}</span>
                    <textarea rows={3} maxLength={500} value={comment} placeholder={tr('commentHint')} onChange={(e) => setComment(e.target.value)} />
                  </label>
                  <button type="button" className="btn primary" disabled={busy || !valid} onClick={() => void save()}>{tr('save')}</button>
                  {saved && <p className="supplier-saved" role="status">{tr('saved')}</p>}
                  {error && <p className="error" role="alert">{error}</p>}
                </section>
              ) : (page.labDueOn || page.priceSom != null || page.comment) && (
                <section className="supplier-card">
                  {page.labDueOn && <p><span className="hint">{tr('labDue')}:</span> {dayText(lang, page.labDueOn)}</p>}
                  {page.priceSom != null && <p><span className="hint">{tr('price')}:</span> {somText(page.priceSom)}</p>}
                  {page.comment && <p className="supplier-comment">{page.comment}</p>}
                </section>
              )}
              {page.updatedAt && <p className="hint">{tr('updated', { when: `${dayText(lang, dateOf(page.updatedAt))}, ${timeOf(page.updatedAt)}` })}</p>}
            </>
          )}
        </>
      )}
      <footer className="supplier-promo">
        <a href="/">{tr('promo')}</a>
      </footer>
    </main>
  )
}
