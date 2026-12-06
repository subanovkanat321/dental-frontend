import { useEffect, useState } from 'react'

import type { Schemas } from '../api/client'
import { addDays, dateOf, formatPhone, somText, timeOf, todayIn } from '../lib/time'
import { KY_MONTHS } from '../patient/linkTexts'
import { LangSwitch } from './LangSwitch'
import { getJson, patchJson, useSiteLang } from './web'
import { xrayToken } from './xrayToken'

type Page = Schemas['SupplierOrderViewsPage']
type Status = 'ACCEPTED' | 'SHIPPING' | 'DELIVERED'
type Lang = 'ru' | 'ky'

const STATUSES: Status[] = ['ACCEPTED', 'SHIPPING', 'DELIVERED']

/** Тексты страницы поставщика — свои: страница отдельная и лёгкая, словарь Mini App ей не нужен. */
const TEXTS = {
  ru: {
    order: 'Заказ № {n}', from: 'от {date}', delivery: 'Доставка', call: 'Позвонить в клинику',
    status: 'Статус заказа', ACCEPTED: 'Принял', SHIPPING: 'В пути', DELIVERED: 'Доставлено', noStatus: 'Отметьте, что заказ принят',
    items: 'Позиции', price: 'Цена за {unit}, сом', optional: 'необязательно', out: 'Нет в наличии',
    total: 'Итого по вашим ценам: {sum}', clinicNote: 'Комментарий клиники', eta: 'Срок доставки', today: 'Сегодня', tomorrow: 'Завтра',
    otherDay: 'Другая дата', comment: 'Ваш комментарий клинике', commentHint: 'Например: «привезём после 15:00»',
    save: 'Сохранить', saved: 'Сохранено — клиника видит.', updated: 'Последнее изменение: {when}',
    cancelled: 'Заказ отменён клиникой', cancelledHint: 'Везти ничего не нужно. Вопросы — позвоните в клинику.',
    received: 'Клиника приняла заказ на склад. Спасибо!',
    gone: 'Ссылка устарела — попросите клинику прислать заказ снова.', offline: 'Нет связи с интернетом — попробуйте ещё раз.',
    promo: 'Принимайте заказы клиник в Tish — бесплатно',
  },
  ky: {
    order: 'Буйрутма № {n}', from: '{date}', delivery: 'Жеткирүү', call: 'Клиникага чалуу',
    status: 'Буйрутманын абалы', ACCEPTED: 'Кабыл алдым', SHIPPING: 'Жолдо', DELIVERED: 'Жеткирилди', noStatus: 'Буйрутманы кабыл алганыңызды белгилеңиз',
    items: 'Товарлар', price: '{unit} баасы, сом', optional: 'милдеттүү эмес', out: 'Сатыкта жок',
    total: 'Сиздин баалар боюнча жалпы: {sum}', clinicNote: 'Клиниканын комментарийи', eta: 'Жеткирүү мөөнөтү', today: 'Бүгүн', tomorrow: 'Эртең',
    otherDay: 'Башка күн', comment: 'Клиникага комментарийиңиз', commentHint: 'Мисалы: «саат 15:00дөн кийин алып барабыз»',
    save: 'Сактоо', saved: 'Сакталды — клиника көрөт.', updated: 'Акыркы өзгөртүү: {when}',
    cancelled: 'Клиника буйрутманы жокко чыгарды', cancelledHint: 'Эч нерсе алып баруунун кереги жок. Суроолор болсо — клиникага чалыңыз.',
    received: 'Клиника буйрутманы кампага кабыл алды. Рахмат!',
    gone: 'Шилтеменин мөөнөтү бүттү — клиникадан буйрутманы кайра жөнөтүүнү сураныңыз.', offline: 'Интернет жок — кайра аракет кылыңыз.',
    promo: 'Клиникалардын буйрутмаларын Tish’те бекер кабыл алыңыз',
  },
} as const

type Key = keyof (typeof TEXTS)['ru']

function translator(lang: Lang) {
  return (key: Key, vars: Record<string, string | number> = {}) =>
    Object.entries(vars).reduce<string>((text, [k, v]) => text.replace(`{${k}}`, String(v)), TEXTS[lang][key])
}

/** «6 декабря» / «6-декабрь» — день по Бишкеку (YYYY-MM-DD). */
function dayText(lang: Lang, date: string): string {
  const d = new Date(`${date}T00:00:00Z`)
  if (lang === 'ky') return `${d.getUTCDate()}-${KY_MONTHS[d.getUTCMonth()]}`
  return new Intl.DateTimeFormat('ru-RU', { timeZone: 'UTC', day: 'numeric', month: 'long' }).format(d)
}

type Row = { id: number; price: string; out: boolean }

const rowsOf = (page: Page): Row[] => page.items.map((i) => ({ id: i.id, price: i.priceSom == null ? '' : String(i.priceSom), out: i.outOfStock }))

const priceOf = (text: string): number | null => (text.trim() === '' ? null : Number(text))

/**
 * Заказ клиники для поставщика по ссылке из WhatsApp (V337 бэкенда): /o#<секрет>. Без входа и пароля — поставщики открывают
 * с телефона. Видно: клиника, адрес доставки, телефон клиники, номер и дата заказа, позиции, комментарий клиники. Отметить:
 * «Принял / В пути / Доставлено» (сохраняется сразу), у позиции — цену за единицу и «Нет в наличии», срок доставки и свой
 * комментарий («Сохранить»). Количество и позиции не меняются — их задаёт клиника. Поля 44px и шрифт 16px: на телефоне не
 * увеличивается при вводе. Отменённый клиникой заказ — «Заказ отменён клиникой»; принятый на склад — только чтение.
 * Внизу ненавязчиво — «Принимайте заказы клиник в Tish — бесплатно».
 */
export function SupplierOrderPage() {
  const token = xrayToken()
  const [lang, setLang] = useSiteLang()
  const t = translator(lang)
  const [page, setPage] = useState<Page | null>(null)
  const [state, setState] = useState<'loading' | 'ok' | 'gone' | 'offline'>(token ? 'loading' : 'gone')
  const [rows, setRows] = useState<Row[]>([])
  const [eta, setEta] = useState('')
  const [comment, setComment] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)

  const take = (data: Page) => {
    setPage(data)
    setRows(rowsOf(data))
    setEta(data.eta ?? '')
    setComment(data.comment ?? '')
  }

  useEffect(() => {
    if (!token) return
    void getJson<Page>(`/web/o/${token}`).then(({ status, data }) => {
      if (data) take(data)
      setState(data ? 'ok' : status === 0 ? 'offline' : 'gone')
    })
  }, [token])

  useEffect(() => {
    if (page) document.title = `${t('order', { n: page.number })} — ${page.clinicName}`
  }, [page, lang]) // eslint-disable-line react-hooks/exhaustive-deps

  const valid = rows.every((r) => r.out || priceOf(r.price) == null || (Number.isInteger(priceOf(r.price)) && priceOf(r.price)! >= 0))

  const save = async (status?: Status) => {
    if (!page || !valid) return
    setBusy(true)
    setError(null)
    setSaved(false)
    const { status: code, data, problem } = await patchJson<Page>(`/web/o/${token}`, {
      status: status ?? null,
      eta: eta || null,
      comment: comment.trim() || null,
      items: rows.map((r) => ({ id: r.id, priceSom: r.out ? null : priceOf(r.price), outOfStock: r.out })),
    })
    setBusy(false)
    if (data) {
      take(data)
      setSaved(true)
      return
    }
    if (code === 404) return setState('gone')
    if (code === 409 && problem?.code === 'purchase-closed') {
      const fresh = await getJson<Page>(`/web/o/${token}`)
      if (fresh.data) take(fresh.data)
      return
    }
    setError(code === 0 ? t('offline') : problem?.errors?.[0]?.message ?? problem?.detail ?? t('offline'))
  }

  const today = todayIn()
  const setRow = (k: number, patch: Partial<Row>) => setRows(rows.map((r, j) => (j === k ? { ...r, ...patch } : r)))
  const total = page ? page.items.reduce((sum, item, k) => {
    const r = rows[k]
    const price = r && !r.out ? priceOf(r.price) : null
    return sum + (price != null && Number.isFinite(price) ? price * item.quantity : 0)
  }, 0) : 0
  const open = page?.state === 'OPEN'

  return (
    <main className="site-page supplier-order">
      <LangSwitch lang={lang} onChange={setLang} />
      {state === 'loading' && <p className="hint">…</p>}
      {state === 'gone' && <p role="alert">{t('gone')}</p>}
      {state === 'offline' && <p role="alert">{t('offline')}</p>}
      {state === 'ok' && page && (
        <>
          <header className="supplier-head">
            <p className="supplier-clinic">{page.clinicName}</p>
            <h1>{t('order', { n: page.number })} <span className="hint">{t('from', { date: dayText(lang, dateOf(page.sentAt)) })}</span></h1>
            {page.clinicAddress && <p><span className="hint">{t('delivery')}:</span> {page.clinicAddress}</p>}
            {page.clinicPhone && (
              <a className="btn supplier-call" href={`tel:+${page.clinicPhone}`}>📞 {t('call')} · <span className="num">{formatPhone(page.clinicPhone)}</span></a>
            )}
          </header>

          {page.state === 'CANCELLED' && (
            <section className="supplier-card supplier-closed" role="status">
              <h2>{t('cancelled')}</h2>
              <p>{t('cancelledHint')}</p>
            </section>
          )}
          {page.state === 'RECEIVED' && <p className="supplier-card supplier-done" role="status">{t('received')}</p>}

          {page.state !== 'CANCELLED' && (
            <>
              {open && (
                <section className="supplier-card" aria-labelledby="supplier-status">
                  <h2 id="supplier-status">{t('status')}</h2>
                  <div className="supplier-statuses" role="group" aria-label={t('status')}>
                    {STATUSES.map((s) => (
                      <button key={s} type="button" className="btn" aria-pressed={page.status === s} disabled={busy || !valid}
                        onClick={() => void save(s)}>{t(s)}</button>
                    ))}
                  </div>
                  {!page.status && <p className="hint">{t('noStatus')}</p>}
                </section>
              )}
              {!open && page.status && <p><span className="supplier-badge">{t(page.status as Status)}</span></p>}

              {page.note && (
                <section className="supplier-card supplier-note" aria-label={t('clinicNote')}>
                  <h2>{t('clinicNote')}</h2>
                  <p>{page.note}</p>
                </section>
              )}

              <section className="supplier-card" aria-labelledby="supplier-items">
                <h2 id="supplier-items">{t('items')}</h2>
                <ul className="supplier-items">
                  {page.items.map((item, k) => {
                    const row = rows[k]!
                    return (
                      <li key={item.id} className={row.out ? 'is-out' : undefined}>
                        <p className="supplier-item-name"><strong>{item.name}</strong> <span className="num">— {item.quantity} {item.unit}</span></p>
                        {open ? (
                          <div className="supplier-item-fields">
                            <label className="field">
                              <span>{t('price', { unit: item.unit })}</span>
                              <input type="number" min={0} step={1} inputMode="numeric" value={row.out ? '' : row.price} disabled={row.out}
                                placeholder={t('optional')} aria-label={`${t('price', { unit: item.unit })}: ${item.name}`}
                                onChange={(e) => setRow(k, { price: e.target.value })} />
                            </label>
                            <button type="button" className="btn supplier-out" aria-pressed={row.out} aria-label={`${t('out')}: ${item.name}`}
                              onClick={() => setRow(k, { out: !row.out })}>{row.out ? '✓ ' : ''}{t('out')}</button>
                          </div>
                        ) : (
                          <p className="hint">
                            {item.outOfStock ? t('out') : item.priceSom != null ? `${somText(item.priceSom)} / ${item.unit}` : null}
                          </p>
                        )}
                      </li>
                    )
                  })}
                </ul>
                {total > 0 && <p>{t('total', { sum: somText(total) })}</p>}
              </section>

              {open ? (
                <section className="supplier-card" aria-label={t('eta')}>
                  <h2>{t('eta')}</h2>
                  <div className="supplier-days" role="group" aria-label={t('eta')}>
                    <button type="button" className="btn" aria-pressed={eta === today} onClick={() => setEta(today)}>{t('today')}</button>
                    <button type="button" className="btn" aria-pressed={eta === addDays(today, 1)} onClick={() => setEta(addDays(today, 1))}>{t('tomorrow')}</button>
                    <label className="field supplier-date">
                      <span className="sr-only">{t('otherDay')}</span>
                      <input type="date" min={today} value={eta} aria-label={t('otherDay')} onChange={(e) => setEta(e.target.value)} />
                    </label>
                  </div>
                  <label className="field">
                    <span>{t('comment')}</span>
                    <textarea rows={3} maxLength={500} value={comment} placeholder={t('commentHint')} onChange={(e) => setComment(e.target.value)} />
                  </label>
                  <button type="button" className="btn primary" disabled={busy || !valid} onClick={() => void save()}>{t('save')}</button>
                  {saved && <p className="supplier-saved" role="status">{t('saved')}</p>}
                  {error && <p className="error" role="alert">{error}</p>}
                </section>
              ) : (page.eta || page.comment) && (
                <section className="supplier-card">
                  {page.eta && <p><span className="hint">{t('eta')}:</span> {dayText(lang, page.eta)}</p>}
                  {page.comment && <p className="supplier-comment">{page.comment}</p>}
                </section>
              )}
              {page.updatedAt && <p className="hint">{t('updated', { when: `${dayText(lang, dateOf(page.updatedAt))}, ${timeOf(page.updatedAt)}` })}</p>}
            </>
          )}
        </>
      )}
      <footer className="supplier-promo">
        <a href="/">{t('promo')}</a>
      </footer>
    </main>
  )
}
