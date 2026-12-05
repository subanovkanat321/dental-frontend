import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useId, useRef, useState, type ReactNode } from 'react'
import { flushSync } from 'react-dom'

import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { contactPhone } from '../lib/guardian'
import { seesMoneyOf } from '../lib/roles'
import { haptic, openLink } from '../lib/telegram'
import { whatsappUrl } from '../lib/texts'
import { shortDate, somNumber, somText } from '../lib/time'
import { sendsItself, useClinicWhatsApp } from '../lib/whatsapp'
import { Select } from '../layout/Select'
import { Spinner } from '../layout/Loading'
import { canMarkPlan, usePlanLeft } from '../schedule/planDoneStore'
import { DocActions } from './SendToPatient'
import { PaperSheet } from './PrintSheet'
import { ActSheet, MemoLangSwitch, MemoPaper, MemoSheet, ReceiptDocs, ReceiptSheet } from './VisitDocs'
import { ReportEditor, ReportWriteMenu } from './VisitReport'
import { errorText, useReportAccess, useReportDraft, VIA_TEXT } from './reportDraft'
import './sendBundle.css'

type Appointment = Schemas['AppointmentView']
type Me = Schemas['BookingViewsMe']
type Item = NonNullable<Schemas['VisitBundlesResult']['item']>
type Channel = NonNullable<Schemas['VisitBundlesRequest']['channel']>
type Sent = Schemas['VisitBundlesSent']
type MemoLang = 'RU' | 'KY'
type Receipt = Schemas['ReceiptsReceiptView']
type SheetImage = NonNullable<Schemas['VisitBundlesRequest']['images']>[number]

/** Как пункт называется в итоге «Отправлено в Telegram: квитанция, памятка, план лечения». */
const ITEM_TEXT: Record<Item, string> = {
  RECEIPT: 'квитанция', ACT: 'акт', MEMO: 'памятка', REPORT: 'сообщение врача', PLAN: 'план лечения',
}

/** Порядок строк — как в макете владельца; порядок сообщений пациенту задаёт сервер (сначала сообщение врача). */
const ORDER: Item[] = ['RECEIPT', 'ACT', 'MEMO', 'REPORT', 'PLAN']

/**
 * «Отправить пациенту» в карточке состоявшегося приёма (2026-12-05, владелец): квитанция, акт, памятка, сообщение от врача
 * и план лечения — галочками и одной кнопкой вместо пяти своих. Строки — только то, что есть и что можно этому сотруднику
 * (те же правила, что у прежних кнопок): нет памятки — нет строки, нет прав на деньги — нет квитанции, нет плана — нет плана.
 * Галочки по умолчанию: квитанция — если была оплата (и «Оплачено заранее»: денег сегодня 0, но приём оплачен), памятка —
 * если она есть, сообщение — когда написано, план — если в нём остались этапы; акт — по выбору.
 *
 * Строка (2026-12-05, владелец: «трудновато понять, как работает») — одна на пункт: галочка, значок, название, короткая
 * подпись («4 000 сом», «После удаления», «черновик готов») и своё маленькое действие справа: «👁 Просмотр» у квитанции,
 * акта и памятки, «✍️ Написать» / «Изменить» у сообщения, «Выбрать» у памятки. Отдельного переключателя «Квитанция | Акт»
 * под строками нет; печать — в просмотре. Памятка — всегда строкой: нет у услуги — «Выбрать».
 *
 * Пациент пишет боту — «Отправить в Telegram (N)»: сервер шлёт отмеченное по очереди (POST …/send-bundle) и отвечает
 * итогом по каждому пункту. Нет бота — сервер собирает один текст (квитанция, акт и план — ссылками на свои страницы):
 * WhatsApp клиники подключён и вид включён (этап 3) — уходит сам (`auto`), иначе CRM открывает чат WhatsApp с ним. Просмотр и печать документов — тут же, без отправки.
 */
export function SendBundle({ appointment: a, me }: { appointment: Appointment; me: Me }) {
  const client = useQueryClient()
  const id = a.id
  const phone = contactPhone(a.patient)
  const money = seesMoneyOf(me, a.doctorId) && (a.paidSom != null || a.chargeSom != null)
  // Памятка: по услуге или выбранная; язык — пациента в боте, можно выбрать
  const [chosen, setChosen] = useState<number | null>(null)
  const [lang, setLang] = useState<MemoLang | null>(null)
  const [picking, setPicking] = useState(false)
  const [memoPrinting, setMemoPrinting] = useState(false)
  const memo = useQuery({
    queryKey: lang ? ['care-memo', id, chosen, lang] : ['care-memo', id, chosen],
    queryFn: () => unwrap(api.GET('/api/appointments/{id}/care-memo', {
      params: { path: { id }, query: { memoId: chosen ?? undefined, lang: lang ?? undefined } },
    })),
    retry: false,
    placeholderData: (prev) => prev,
  })
  const memos = useQuery({ queryKey: ['care-memos'], queryFn: () => unwrap(api.GET('/api/care-memos')), enabled: picking })
  const m = memo.data?.memoId != null ? memo.data : null
  const access = useReportAccess(a, me)
  const report = useReportDraft(a)
  // Текст сообщения раскрыт под строкой: сразу после «Написать», дальше — «Изменить» / «Свернуть»
  const [writing, setWriting] = useState(false)
  const [seenDraft, setSeenDraft] = useState(report.draft)
  if (seenDraft !== report.draft) {
    setSeenDraft(report.draft)
    setWriting(report.draft != null)
  }
  const uid = useId()
  const planAllowed = canMarkPlan(me, a)
  const planLeft = usePlanLeft(a, planAllowed)

  const available: Record<Item, boolean> = {
    RECEIPT: money, ACT: money, MEMO: m != null, REPORT: access.allowed, PLAN: planAllowed && planLeft.length > 0,
  }
  const defaults: Record<Item, boolean> = {
    // «Оплачено заранее» — 0 сом сегодня, но приём оплачен: квитанция тоже нужна (раньше галочка не стояла)
    RECEIPT: (a.paidSom ?? 0) > 0 || a.freeReason === 'PREPAID', ACT: false, MEMO: m != null, REPORT: report.draft != null, PLAN: planLeft.length > 0,
  }
  const [ticks, setTicks] = useState<Partial<Record<Item, boolean>>>({})
  const ticked = (item: Item) => available[item] && (item !== 'REPORT' || report.draft != null) && (ticks[item] ?? defaults[item])
  const items = ORDER.filter(ticked)
  const telegram = memo.data?.telegram ?? a.patient.telegram
  // WhatsApp клиники подключён и «Отправить пациенту» включено (этап 3) — Tish отправит сам, wa.me не нужен
  const wa = useClinicWhatsApp()
  const itself = sendsItself(wa.data, 'DOCUMENTS')
  // В WhatsApp документы и план — ссылками на свои страницы: подсказка называет отмеченные
  const links = items.filter((i) => i === 'RECEIPT' || i === 'ACT' || i === 'PLAN').map((i) => ITEM_TEXT[i])
  // Tish шлёт сам — квитанция и акт уходят картинкой листа (со ссылкой в подписи), план — ссылкой
  const docs = items.filter((i) => i === 'RECEIPT' || i === 'ACT').map((i) => ITEM_TEXT[i])
  const plan = items.includes('PLAN')

  // Квитанция и акт картинкой (дополнение ADR 0014): Tish шлёт в WhatsApp сам — рисуем тот же лист, что «📷 Отправить листом»,
  // за краем экрана и кладём PNG в запрос; сервер отправит его в окне 24 ч с подписью-ссылкой, вне окна — ссылкой
  const [capture, setCapture] = useState<Receipt[]>([])
  const sheets = useRef(new Map<string, HTMLElement>())
  const images = async (docs: Item[]): Promise<SheetImage[] | undefined> => {
    if (!docs.length) return undefined
    try {
      const receipts = await Promise.all(docs.map((kind) => unwrap(api.POST('/api/appointments/{id}/receipt/number', {
        params: { path: { id }, query: { kind: kind as 'RECEIPT' | 'ACT' } },
      }))))
      flushSync(() => setCapture(receipts))
      const { sheetPng } = await import('./sheetImage')
      const out: SheetImage[] = []
      for (const item of docs) {
        const el = sheets.current.get(item)
        if (el) out.push({ item, png: await base64(await sheetPng(el)) })
      }
      return out
    } catch {
      return undefined // не нарисовалось — уйдёт ссылкой, как раньше
    } finally {
      setCapture([])
    }
  }

  const [result, setResult] = useState<{ channel: Channel; sent: Sent } | null>(null)
  const send = useMutation<Sent, ApiError, { channel: Channel; items: Item[] }>({
    mutationFn: async ({ channel, items }) => unwrap(api.POST('/api/appointments/{id}/send-bundle', {
      params: { path: { id } },
      body: {
        channel, items, memoId: m?.memoId ?? undefined, lang: m?.lang ?? undefined,
        report: items.includes('REPORT') ? { text: report.text, ai: report.draft?.ai ?? false, doctorPhone: report.withPhone } : undefined,
        images: channel === 'WHATSAPP' && itself ? await images(items.filter((i) => i === 'RECEIPT' || i === 'ACT')) : undefined,
      },
    })),
    onSuccess: (sent, { channel }) => {
      const results = sent.results ?? []
      haptic(results.every((r) => r.ok) ? 'success' : 'warning')
      if (channel === 'WHATSAPP' && phone && sent.text && !sent.auto) openLink(whatsappUrl(phone, sent.text))
      if (results.some((r) => r.item === 'REPORT' && r.ok)) report.clear(true)
      setResult({ channel, sent })
      void client.invalidateQueries({ queryKey: ['visit-report', id] })
      void client.invalidateQueries({ queryKey: ['plan-offers', a.patient.id] })
      void client.invalidateQueries({ queryKey: ['receipt', id] })
    },
    onError: () => haptic('error'),
  })

  const shown = ORDER.filter((i) => available[i])
  if (!shown.length && !memo.isSuccess) return null
  /**
   * Строка пункта: галочка с названием (имя для читалки — `name`, подпись — описанием), справа — своё действие, под
   * строкой — раскрытое (выбор памятки, текст сообщения, просмотр).
   */
  const row = ({ item, icon, title, name, sub, act, more, disabled = false, off = false }: {
    item: Item | 'MEMO_NONE'; icon: string; title: string; name: string; sub?: ReactNode; act?: ReactNode; more?: ReactNode
    disabled?: boolean; off?: boolean
  }) => {
    const subId = `${uid}-${item}`
    const real = item !== 'MEMO_NONE'
    return (
      <li key={item} className={`send-row${off ? ' off' : ''}`}>
        <label className="check send-check">
          <input type="checkbox" aria-label={name} aria-describedby={sub ? subId : undefined}
            checked={real ? ticked(item) : false} disabled={!real || disabled || send.isPending}
            onChange={(e) => real && setTicks({ ...ticks, [item]: e.target.checked })} />
          <span className="send-ico" aria-hidden="true">{icon}</span>
          <span className="send-text">
            <span className="send-title">{title}</span>
            {sub && <span className="send-sub" id={subId}>{sub}</span>}
          </span>
        </label>
        {act && <div className="send-act">{act}</div>}
        {more}
      </li>
    )
  }

  const memoPicker = (
    <div className="send-more send-memo-pick">
      <Select aria-label="Выбрать памятку" value={m?.memoId ?? ''} onChange={(e) => { setChosen(e.target.value ? Number(e.target.value) : null); setPicking(false) }}>
        <option value="">{m == null ? 'Выберите памятку…' : 'Как у услуги'}</option>
        {(memos.data ?? []).filter((x) => x.active !== false || x.id === m?.memoId).map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}
      </Select>
      {m?.ky && <MemoLangSwitch value={m.lang ?? 'RU'} patientLang={m.patientLang} onChange={setLang} />}
      <button type="button" className="link small" onClick={() => setPicking(false)}>Готово</button>
    </div>
  )

  const paidSom = a.paidSom ?? 0
  const cost = a.chargeSom ?? paidSom
  const receiptSub = a.debtSom > 0 ? (paidSom > 0 ? `оплачено ${somNumber(paidSom)} из ${somText(cost)}` : `всё в долг · ${somText(cost)}`)
      : paidSom > 0 ? `на ${somText(paidSom)}` : a.freeReason === 'PREPAID' ? 'оплачено заранее' : 'без оплаты'
  const actSub = cost > 0 ? `работы на ${somText(cost)}` : 'выполненные работы'

  if (result) {
    const results = result.sent.results ?? []
    const ok = results.filter((r) => r.ok).map((r) => ITEM_TEXT[r.item!])
    const failed = results.filter((r) => !r.ok)
    const whatsapp = result.channel === 'WHATSAPP'
    const auto = whatsapp && result.sent.auto
    return (
      <section className="send-bundle" aria-label="Отправить пациенту">
        <h3>Отправить пациенту</h3>
        {ok.length > 0 && (
          <p className="tone-ok" role="status">✓ {auto ? `Отправлено в WhatsApp с номера клиники: ${ok.join(', ')}`
            : whatsapp ? `Открыли WhatsApp одним сообщением: ${ok.join(', ')} — нажмите там «Отправить»`
              : `Отправлено в Telegram: ${ok.join(', ')}`}</p>
        )}
        {failed.map((r) => (
          <p key={r.item} className="error small" role="alert">Не ушло — {ITEM_TEXT[r.item!]}: {r.error ?? 'не получилось'}</p>
        ))}
        <div className="actions">
          {!whatsapp && phone && failed.some((r) => r.code === 'not-delivered') && (
            <button type="button" className="btn small" disabled={send.isPending}
              onClick={() => send.mutate({ channel: 'WHATSAPP', items: failed.filter((r) => r.code === 'not-delivered').map((r) => r.item!) })}>
              Отправить не дошедшее в WhatsApp</button>
          )}
          <button type="button" className="btn small" onClick={() => { setResult(null); setTicks({}); send.reset() }}>Отправить ещё</button>
        </div>
      </section>
    )
  }

  return (
    <section className="send-bundle" aria-label="Отправить пациенту">
      <h3>Отправить пациенту</h3>
      {(telegram || phone) && <p className="hint small send-lead">{telegram
        ? 'Отметьте, что отправить пациенту, — бот пришлёт в Telegram'
        : 'Отметьте, что отправить пациенту, — уйдёт одним сообщением в WhatsApp'}</p>}
      <ul className="send-rows">
        {available.RECEIPT && row({
          item: 'RECEIPT', icon: '🧾', title: 'Квитанция', name: '🧾 Квитанция', sub: receiptSub,
          act: <div className="send-doc"><ReceiptDocs appointment={a} me={me} sendable={false} only="RECEIPT" /></div>,
        })}
        {available.ACT && row({
          item: 'ACT', icon: '📄', title: 'Акт выполненных работ', name: '📄 Акт выполненных работ', sub: actSub,
          act: <div className="send-doc"><ReceiptDocs appointment={a} me={me} sendable={false} only="ACT" /></div>,
        })}
        {m ? row({
          item: 'MEMO', icon: '📋', title: 'Памятка', name: `📋 Памятка «${m.title}»`,
          sub: <>{m.title}{m.lang === 'KY' ? ' · на кыргызском' : ''}{!picking && <> · <button type="button" className="link small send-other"
            aria-label="другая" aria-expanded={picking} onClick={() => setPicking(true)}>другая ▾</button></>}</>,
          act: (
            <div className="send-doc">
              <DocActions compact label={`памятка «${m.title}»`} phone={phone} message={m}
                paper={{ render: () => <MemoPaper appointment={a} memo={m} />, image: { fileName: 'pamyatka.png' } }}
                onPrint={() => setMemoPrinting(true)} />
            </div>
          ),
          more: picking ? memoPicker : undefined,
        }) : memo.isSuccess && row({
          // Нет памятки у услуги — строка всё равно есть: «Выбрать»
          item: 'MEMO_NONE', icon: '📋', title: 'Памятка после процедуры', name: '📋 Памятка после процедуры', off: true,
          sub: 'не выбрана — у услуги своей нет',
          act: !picking && <button type="button" className="btn small send-act-btn" onClick={() => setPicking(true)}>Выбрать</button>,
          more: picking ? memoPicker : undefined,
        })}
        {available.REPORT && row({
          item: 'REPORT', icon: '💬', title: `Сообщение от врача${report.draft?.ai ? ' (ИИ)' : ''}`, name: '💬 Сообщение от врача',
          disabled: report.draft == null, off: report.draft == null,
          sub: report.draft ? firstLine(report.text) || 'черновик готов'
            : report.make.isPending ? <><Spinner />{report.make.variables === 'AI' ? 'ИИ пишет…' : 'Составляем…'}</>
              : access.last ? `отправлено ${shortDate(access.last.sentAt!)} ${VIA_TEXT[access.last.via!]}` : 'не написано',
          act: report.draft
            ? <button type="button" className="btn small send-act-btn" aria-expanded={writing} onClick={() => setWriting(!writing)}>
              {writing ? 'Свернуть' : '✏️ Изменить'}</button>
            : <ReportWriteMenu report={report} again={access.last != null} />,
          more: <>
            {report.make.error && <p className="send-more error small" role="alert">{errorText(report.make.error)}</p>}
            {writing && <ReportEditor appointment={a} me={me} report={report} />}
          </>,
        })}
        {available.PLAN && row({
          item: 'PLAN', icon: '🦷', title: 'План лечения', name: '🦷 План лечения', sub: `осталось этапов: ${planLeft.length}`,
        })}
      </ul>
      <div className="actions">
        {telegram ? (
          <button type="button" className="btn send-go" disabled={!items.length || send.isPending} onClick={() => send.mutate({ channel: 'TELEGRAM', items })}>
            {send.isPending && <Spinner />}{items.length ? `Отправить в Telegram · ${items.length}` : 'Отметьте, что отправить'}</button>
        ) : phone ? (
          <button type="button" className="btn send-go" disabled={!items.length || send.isPending} onClick={() => send.mutate({ channel: 'WHATSAPP', items })}>
            {send.isPending && <Spinner />}{items.length ? `Отправить в WhatsApp · ${items.length}` : 'Отметьте, что отправить'}</button>
        ) : null}
        {telegram && phone && items.length > 0 && (
          <button type="button" className="link" disabled={send.isPending} onClick={() => send.mutate({ channel: 'WHATSAPP', items })}>или в WhatsApp</button>
        )}
      </div>
      {!telegram && !phone && <p className="hint small">Пациент не в Telegram и без телефона — отправить некуда, распечатайте.</p>}
      {!telegram && phone && items.length > 0 && (itself ? (
        <p className="hint small">Tish отправит сам в WhatsApp с номера клиники{docs.length ? `: ${docs.join(', ')} — картинкой` : ''}
          {plan ? `${docs.length ? ', ' : ': '}план лечения — ссылкой` : ''}
          {items.includes('RECEIPT') && a.debtSom > 0 ? '; остался долг — следом QR для оплаты картинкой, если он задан' : ''}. Статус — «📲 WhatsApp» в карточке приёма.</p>
      ) : (
        <p className="hint small">Откроется WhatsApp с одним текстом{links.length ? `: ${links.join(', ')} — ${links.length > 1 ? 'ссылками' : 'ссылкой'}` : ''}.</p>
      ))}
      {send.error && <p className="error" role="alert">{errorText(send.error)}</p>}
      {memoPrinting && m && <MemoSheet appointment={a} memo={m} onClose={() => setMemoPrinting(false)} />}
      {capture.length > 0 && (
        <div className="sheet-capture" aria-hidden="true">
          {capture.map((r) => (
            <PaperSheet key={r.kind} format="a4" sheetRef={(el) => { if (el) sheets.current.set(r.kind!, el); else sheets.current.delete(r.kind!) }}>
              {r.kind === 'ACT' ? <ActSheet r={r} /> : <ReceiptSheet r={r} narrow={false} />}
            </PaperSheet>
          ))}
        </div>
      )}
    </section>
  )
}

/** PNG → base64 без префикса data: — так его ждёт сервер (VisitBundlesImage.png). */
function base64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result).replace(/^data:[^,]*,/, ''))
    reader.onerror = () => reject(reader.error ?? new Error('Не прочиталось'))
    reader.readAsDataURL(blob)
  })
}

/** Первая непустая строка черновика после приветствия — подпись строки «Сообщение от врача». */
function firstLine(text: string): string {
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean)
  return (lines.length > 1 && /^(Здравствуйте|Саламатсызбы)/i.test(lines[0]!) ? lines[1] : lines[0]) ?? ''
}
