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
import { MessagePreview } from './MessagePreview'
import { DocActions } from './SendToPatient'
import { PaperSheet } from './PrintSheet'
import { PlanSendSheet } from './PlanSend'
import { ActSheet, MemoLangSwitch, MemoPaper, MemoSheet, ReceiptDocs, ReceiptSheet } from './VisitDocs'
import { ReportEditor, ReportWriteMenu } from './VisitReport'
import { errorText, useReportAccess, useReportDraft, VIA_TEXT } from './reportDraft'
import { checklistKey } from '../schedule/checklistText'
import './sendBundle.css'

type Appointment = Schemas['AppointmentView']
type Me = Schemas['BookingViewsMe']
type Item = NonNullable<Schemas['VisitBundlesResult']['item']>
type Channel = NonNullable<Schemas['VisitBundlesRequest']['channel']>
type Sent = Schemas['VisitBundlesSent']
type MemoLang = 'RU' | 'KY'
type Receipt = Schemas['ReceiptsReceiptView']
type SheetImage = NonNullable<Schemas['VisitBundlesRequest']['images']>[number]
type Preview = Schemas['VisitBundlesPreview']
type WhatDone = NonNullable<Schemas['VisitBundlesRequest']['whatDone']>
/** Строка блока: «Что сделали» (сообщение врача и/или акт), памятка, квитанция, план */
type Row = 'WHAT' | 'MEMO' | 'RECEIPT' | 'PLAN'

/** Как пункт называется в итоге «Отправлено в Telegram: квитанция, памятка, план лечения». */
const ITEM_TEXT: Record<Item, string> = {
  RECEIPT: 'квитанция', ACT: 'акт', MEMO: 'памятка', REPORT: 'сообщение врача', PLAN: 'план лечения',
}

/** Порядок — как в сообщении пациенту: «что сделали» (сообщение врача, акт), памятка, квитанция, план. */
const ORDER: Item[] = ['REPORT', 'ACT', 'MEMO', 'RECEIPT', 'PLAN']

const WHAT_TEXT: Record<WhatDone, string> = { DOCTOR: 'Сообщение врача', ACT: 'Акт', BOTH: 'Оба' }

/**
 * «Отправить пациенту» в карточке состоявшегося приёма (2026-12-05, владелец): квитанция, акт, памятка, сообщение от врача
 * и план лечения — галочками и одной кнопкой вместо пяти своих. Строки — только то, что есть и что можно этому сотруднику
 * (те же правила, что у прежних кнопок): нет памятки — нет строки, нет прав на деньги — нет квитанции, нет плана — нет плана.
 * Галочки по умолчанию: квитанция — если была оплата (и «Оплачено заранее»: денег сегодня 0, но приём оплачен), памятка —
 * если она есть, сообщение — когда написано, план — если в нём остались этапы; акт — по выбору.
 *
 * Строка (2026-12-05, владелец: «трудновато понять, как работает») — одна на пункт: галочка, значок, название, короткая
 * подпись («4 000 сом», «После удаления», «черновик готов») и своё маленькое действие справа: «🔍 Просмотр» у документа
 * и памятки, «✍️ Написать» / «Изменить» у сообщения, «Выбрать» у памятки. Печать — в просмотре. Памятка — всегда строкой:
 * нет у услуги — «Выбрать».
 *
 * Сообщение после приёма (2026-12-06, владелец: «сообщение врача и акт — по смыслу одно и то же»): строка «Что сделали» —
 * выбор из трёх «Сообщение врача / Акт / Оба» (по умолчанию сообщение врача; не написано — акт), галочкой её можно
 * выключить. Квитанция — своя галочка (по умолчанию — если приём оплачен), её ссылка — в конце. Всё уходит ОДНИМ
 * сообщением в порядке владельца (шапка, что сделали и акт, «Что делать дальше», один «Позвоните, если», квитанция,
 * телефоны, «Приведите друга»); «🔍 Как увидит пациент» показывает ровно его — текст собирает сервер (POST
 * …/send-bundle/preview с тем же телом, что отправка). Под строками — будет ли в конце «Приведите друга».
 *
 * Пациент пишет боту — «Отправить в Telegram (N)»: сервер шлёт отмеченное по очереди (POST …/send-bundle) и отвечает
 * итогом по каждому пункту. Нет бота — сервер собирает один текст (квитанция, акт и план — ссылками на свои страницы):
 * WhatsApp клиники подключён и вид включён (этап 3) — уходит сам (`auto`), иначе CRM открывает чат WhatsApp с ним. Просмотр и печать документов — тут же, без отправки.
 */
export function SendBundle({ appointment: a, me, folded = false }: {
  appointment: Appointment
  me: Me
  /**
   * Свёрнуто одной строкой «📤 Отправить пациенту ›» и что уже отправляли (карточка приёма, 2026-12-11, владелец:
   * «оставь только главное»); нажали — весь блок. Отправка, просмотр и отметка чек-листа — те же
   */
  folded?: boolean
}) {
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
  const [open, setOpen] = useState(false)
  const [seenDraft, setSeenDraft] = useState(report.draft)
  if (seenDraft !== report.draft) {
    setSeenDraft(report.draft)
    setWriting(report.draft != null)
  }
  const uid = useId()
  const planAllowed = canMarkPlan(me, a)
  const planLeft = usePlanLeft(a, planAllowed)
  // «📤 Отправить план…» в строке плана — то же окно, что под планом в медкарте (куда и как: ссылка, картинка, PDF)
  const [planSheet, setPlanSheet] = useState(false)
  const planAll = useQuery({
    queryKey: ['plan', a.patient.id],
    queryFn: () => unwrap(api.GET('/api/patients/{patientId}/plan', { params: { path: { patientId: a.patient.id } } })),
    enabled: planSheet,
    retry: false,
  }).data

  // «Что сделали»: сообщение врача, акт или оба. Выбор из трёх — когда можно и то и другое; по умолчанию всегда сообщение
  // врача (владелец 2026-12-07: акт почти не отправляют). Пока оно не написано — в строке «Написать», акт — только выбором
  const reportOk = access.allowed
  const actOk = money
  const [choice, setChoice] = useState<WhatDone | null>(null)
  const what: WhatDone = !actOk ? 'DOCTOR' : !reportOk ? 'ACT'
    : choice ?? 'DOCTOR'
  const wantsDoctor = what !== 'ACT'
  const wantsAct = what !== 'DOCTOR'
  // Что из «Что сделали» уйдёт: сообщение — только написанное
  const whatItems: Item[] = [...(wantsDoctor && report.draft != null ? ['REPORT' as const] : []), ...(wantsAct ? ['ACT' as const] : [])]
  const available: Record<Row, boolean> = {
    WHAT: reportOk || actOk, MEMO: m != null, RECEIPT: money, PLAN: planAllowed && planLeft.length > 0,
  }
  // «Оплачено заранее» — 0 сом сегодня, но приём оплачен: квитанция тоже нужна (раньше галочка не стояла)
  const receiptDefault = (a.paidSom ?? 0) > 0 || a.freeReason === 'PREPAID'
  const defaults: Record<Row, boolean> = { WHAT: true, MEMO: true, RECEIPT: receiptDefault, PLAN: true }
  const [ticks, setTicks] = useState<Partial<Record<Row, boolean>>>({})
  const ticked = (row: Row) => available[row] && (row !== 'WHAT' || whatItems.length > 0) && (ticks[row] ?? defaults[row])
  const rowOf = (item: Item): Row => item === 'REPORT' || item === 'ACT' ? 'WHAT' : item
  const items = ORDER.filter((i) => ticked(rowOf(i)) && (rowOf(i) !== 'WHAT' || whatItems.includes(i)))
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

  // Тело запроса — одно для отправки и просмотра: просмотр показывает ровно то, что уйдёт. «Что сделали» — whatDone,
  // квитанция — receipt; в items — только памятка и план
  const body = (channel: Channel, items: Item[]): Schemas['VisitBundlesRequest'] => {
    const doctor = items.includes('REPORT')
    const act = items.includes('ACT')
    return {
      channel, items: items.filter((i) => i === 'MEMO' || i === 'PLAN'), memoId: m?.memoId ?? undefined, lang: m?.lang ?? undefined,
      whatDone: doctor && act ? 'BOTH' : doctor ? 'DOCTOR' : act ? 'ACT' : undefined, receipt: items.includes('RECEIPT'),
      report: doctor ? { text: report.text, ai: report.draft?.ai ?? false, doctorPhone: report.withPhone } : undefined,
    }
  }
  // «Куда» (2026-12-10, как в «Отправить план пациенту»): в боте — Telegram, иначе WhatsApp; есть оба — выбор сверху
  const [where, setWhere] = useState<Channel | null>(null)
  const channel: Channel = telegram && phone ? (where ?? 'TELEGRAM') : telegram ? 'TELEGRAM' : 'WHATSAPP'
  // Одно сообщение после приёма — когда отмечены «что сделали» или памятка; только квитанция и план уходят как раньше
  const combined = items.includes('REPORT') || items.includes('ACT') || items.includes('MEMO')
  const reachable = Boolean(telegram || phone)
  // «Приведите друга» в конце — будет ли (не чаще раза в 30 дней). Спрашиваем просмотр с одним планом: сервер тогда текст
  // не собирает и ничего не проверяет, только отвечает про приглашение
  const referral = useQuery({
    queryKey: ['bundle-referral', id, channel],
    queryFn: () => unwrap(api.POST('/api/appointments/{id}/send-bundle/preview', {
      params: { path: { id } }, body: { channel, items: ['PLAN'] },
    })),
    enabled: combined && reachable,
    retry: false,
    staleTime: 60_000,
  }).data?.referral
  const sig = JSON.stringify(body(channel, items))
  const [preview, setPreview] = useState<{ sig: string; channel: Channel; data: Preview } | null>(null)
  const look = useMutation<Preview, ApiError, Channel>({
    mutationFn: (c) => unwrap(api.POST('/api/appointments/{id}/send-bundle/preview', { params: { path: { id } }, body: body(c, items) })),
    onSuccess: (data, c) => setPreview({ sig, channel: c, data }),
  })
  // Отметили другое или поправили текст — прежний просмотр уже не про то, что уйдёт
  const shownPreview = preview?.sig === sig ? preview : null

  const [result, setResult] = useState<{ channel: Channel; sent: Sent } | null>(null)
  const send = useMutation<Sent, ApiError, { channel: Channel; items: Item[] }>({
    mutationFn: async ({ channel, items }) => unwrap(api.POST('/api/appointments/{id}/send-bundle', {
      params: { path: { id } },
      body: {
        ...body(channel, items),
        images: channel === 'WHATSAPP' && itself ? await images(items.filter((i) => i === 'RECEIPT' || i === 'ACT')) : undefined,
      },
    })),
    onSuccess: (sent, { channel }) => {
      const results = sent.results ?? []
      haptic(results.every((r) => r.ok) ? 'success' : 'warning')
      if (channel === 'WHATSAPP' && phone && sent.text && !sent.auto) openLink(whatsappUrl(phone, sent.text))
      if (results.some((r) => r.item === 'REPORT' && r.ok)) report.clear(true)
      setResult({ channel, sent })
      setPreview(null)
      void client.invalidateQueries({ queryKey: ['visit-report', id] })
      void client.invalidateQueries({ queryKey: ['bundle-referral', id] })
      void client.invalidateQueries({ queryKey: ['plan-offers', a.patient.id] })
      void client.invalidateQueries({ queryKey: ['receipt', id] })
      // «Рекомендации выданы» в чек-листе приёма отмечается по отправке — перечитать сразу, а не при следующем открытии
      void client.invalidateQueries({ queryKey: checklistKey(id) })
    },
    onError: () => haptic('error'),
  })

  const shown = (['WHAT', 'MEMO', 'RECEIPT', 'PLAN'] as Row[]).filter((r) => available[r])
  const telegramMain = channel === 'TELEGRAM'
  if (!shown.length && !memo.isSuccess) return null
  const sentLine = access.last ? `отправлено ${shortDate(access.last.sentAt!)} ${VIA_TEXT[access.last.via!]}` : 'ещё не отправляли'
  if (folded && !open && !result) {
    return (
      <section className="send-bundle send-folded" aria-label="Отправить пациенту">
        <button type="button" className="send-fold-head" aria-expanded={false} onClick={() => setOpen(true)}>
          <span className="send-fold-title"><span aria-hidden="true">📤 </span>Отправить пациенту</span>
          <span className="send-fold-status">{sentLine}</span>
          <span className="send-fold-chev" aria-hidden="true">›</span>
        </button>
      </section>
    )
  }
  // Развёрнутый из строки — заголовок сворачивает обратно
  const head = folded
    ? <button type="button" className="send-fold-head" aria-expanded onClick={() => setOpen(false)}>
        <span className="send-fold-title"><span aria-hidden="true">📤 </span>Отправить пациенту</span>
        <span className="send-fold-chev" aria-hidden="true">›</span></button>
    : <h3>Отправить пациенту</h3>
  /**
   * Строка пункта: галочка с названием (имя для читалки — `name`, подпись — описанием), справа — своё действие, под
   * строкой — раскрытое (выбор памятки, текст сообщения, просмотр).
   */
  const row = ({ item, icon, title, name, sub, act, more, disabled = false, off = false }: {
    item: Row | 'MEMO_NONE'; icon: string; title: string; name: string; sub?: ReactNode; act?: ReactNode; more?: ReactNode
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
  // Сообщение врача в строке «Что сделали»: подпись и действие «Написать» / «Изменить»
  const reportSub: ReactNode = report.draft ? `${report.draft.ai ? 'ИИ · ' : ''}${firstLine(report.text) || 'черновик готов'}`
    : report.make.isPending ? <><Spinner />{report.make.variables === 'AI' ? 'ИИ пишет…' : 'Составляем…'}</>
      : access.last ? `сообщение отправлено ${shortDate(access.last.sentAt!)} ${VIA_TEXT[access.last.via!]}` : 'сообщение не написано'
  const reportAct = report.draft
    ? <button type="button" className="btn small send-act-btn" aria-expanded={writing} onClick={() => setWriting(!writing)}>
      {writing ? 'Свернуть' : '✏️ Изменить'}</button>
    : <ReportWriteMenu report={report} again={access.last != null} />
  const actDocs = <div className="send-doc"><ReceiptDocs key="ACT" appointment={a} me={me} sendable={false} only="ACT" /></div>

  if (result) {
    const results = result.sent.results ?? []
    const ok = results.filter((r) => r.ok).map((r) => ITEM_TEXT[r.item!])
    const failed = results.filter((r) => !r.ok)
    const whatsapp = result.channel === 'WHATSAPP'
    const auto = whatsapp && result.sent.auto
    return (
      <section className="send-bundle" aria-label="Отправить пациенту">
        {head}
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
      {head}
      {(telegram || phone) && <p className="hint small send-lead">{channel === 'TELEGRAM'
        ? 'Отметьте, что отправить пациенту, — бот пришлёт в Telegram'
        : 'Отметьте, что отправить пациенту, — уйдёт одним сообщением в WhatsApp'}</p>}
      <ul className="send-rows">
        {available.WHAT && row({
          // «Что сделали»: сообщение врача и акт — об одном (владелец 2026-12-06), поэтому один выбор из трёх
          item: 'WHAT', icon: what === 'ACT' ? '📄' : '💬', title: 'Что сделали', name: 'Что сделали',
          disabled: whatItems.length === 0, off: whatItems.length === 0,
          sub: what === 'ACT' ? `акт · ${actSub}` : what === 'BOTH' ? <>{reportSub} + акт</> : reportSub,
          act: what === 'ACT' ? actDocs : what === 'DOCTOR' ? reportAct : undefined,
          more: <>
            {reportOk && actOk && (
              <div className="send-more">
                <div className="segments send-what" role="group" aria-label="Что сделали: что отправить">
                  {(['DOCTOR', 'ACT', 'BOTH'] as WhatDone[]).map((w) => (
                    <button key={w} type="button" aria-pressed={what === w} disabled={send.isPending} onClick={() => setChoice(w)}>{WHAT_TEXT[w]}</button>
                  ))}
                </div>
                {what === 'BOTH' && reportAct}
              </div>
            )}
            {what === 'BOTH' && <div className="send-what-act"><span className="send-sub">📄 и ссылка на акт · {actSub}</span>{actDocs}</div>}
            {wantsDoctor && report.make.error && <p className="send-more error small" role="alert">{errorText(report.make.error)}</p>}
            {wantsDoctor && writing && <ReportEditor appointment={a} me={me} report={report} previewing={look.isPending}
              onPreview={() => look.mutate(channel)} />}
          </>,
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
        {money && row({
          // Квитанция — своя галочка; её ссылка — в конце сообщения, перед телефонами
          item: 'RECEIPT', icon: '🧾', title: 'Квитанция', name: '🧾 Квитанция', sub: receiptSub,
          act: <div className="send-doc"><ReceiptDocs key="RECEIPT" appointment={a} me={me} sendable={false} only="RECEIPT" /></div>,
        })}
        {available.PLAN && row({
          item: 'PLAN', icon: '🦷', title: 'План лечения', name: '🦷 План лечения', sub: `осталось этапов: ${planLeft.length} · ссылкой с «Согласен»`,
          // Отдельно картинкой, PDF или со сроком и ценами «до» — то же окно, что в медкарте. Было «📤 Отдельно…» — непонятно,
          // что за кнопка (UX-проход 2026-12-11): подпись говорит, что откроется выбор, как отправить. «план» видно из строки —
          // на кнопке его нет (на телефоне иначе сжимает строку), в имени для скринридера — есть
          act: <button type="button" className="btn small send-act-btn" aria-label="Как отправить план…" onClick={() => setPlanSheet(true)}>Как отправить…</button>,
        })}
      </ul>
      {combined && reachable && referral?.on && (
        <p className="hint small send-referral" role="note" aria-label="Приведите друга">{referralText(referral, telegramMain)}</p>
      )}
      {shownPreview && (
        <div className="send-preview" role="region" aria-label="Как увидит пациент">
          <p className="hint small">Так увидит пациент{shownPreview.data.lang === 'KY' ? ' · на кыргызском' : ''}. Ссылки появятся при отправке.</p>
          <MessagePreview text={shownPreview.data.text ?? ''} channel={shownPreview.channel} parts={shownPreview.data.parts}
            auto={shownPreview.channel === 'WHATSAPP' && itself} label="Сообщение пациенту" />
          {shownPreview.data.stars && <p className="hint small">⭐ Под сообщением — «Как прошёл приём?» и кнопки ⭐1–5.</p>}
          {shownPreview.data.separate?.includes('PLAN') && (
            <p className="hint small">🦷 План лечения придёт следом отдельным сообщением — с кнопкой «Согласен».</p>
          )}
          {(shownPreview.data.results ?? []).filter((r) => !r.ok).map((r) => (
            <p key={r.item} className="error small" role="alert">Не войдёт — {ITEM_TEXT[r.item!]}: {r.error ?? 'не получилось'}</p>
          ))}
          <button type="button" className="link small" onClick={() => setPreview(null)}>Закрыть просмотр</button>
        </div>
      )}
      {telegram && phone && (
        <div className="send-where">
          <span className="send-where-label" id={`${uid}-where`}>Куда</span>
          <div className="segments" role="group" aria-labelledby={`${uid}-where`}>
            <button type="button" aria-pressed={channel === 'TELEGRAM'} disabled={send.isPending} onClick={() => setWhere('TELEGRAM')}>✈️ Telegram</button>
            <button type="button" aria-pressed={channel === 'WHATSAPP'} disabled={send.isPending} onClick={() => setWhere('WHATSAPP')}>💬 WhatsApp</button>
          </div>
        </div>
      )}
      <div className="actions">
        {reachable && (
          <button type="button" className="btn send-go" disabled={!items.length || send.isPending} onClick={() => send.mutate({ channel, items })}>
            {send.isPending && <Spinner />}{items.length ? `Отправить в ${channel === 'TELEGRAM' ? 'Telegram' : 'WhatsApp'} · ${items.length}` : 'Отметьте, что отправить'}</button>
        )}
        {combined && reachable && !shownPreview && (
          <button type="button" className="link" disabled={look.isPending || send.isPending} onClick={() => look.mutate(channel)}>
            {look.isPending && <Spinner />}🔍 Как увидит пациент</button>
        )}
      </div>
      {!telegram && !phone && <p className="hint small">Пациент не в Telegram и без телефона — отправить некуда, распечатайте.</p>}
      {channel === 'WHATSAPP' && phone && items.length > 0 && (itself ? (
        <p className="hint small">Tish отправит сам в WhatsApp с номера клиники{docs.length ? `: ${docs.join(', ')} — картинкой` : ''}
          {plan ? `${docs.length ? ', ' : ': '}план лечения — ссылкой` : ''}
          {items.includes('RECEIPT') && a.debtSom > 0 ? '; остался долг — следом QR для оплаты картинкой, если он задан' : ''}. Статус — «📲 WhatsApp» в карточке приёма.</p>
      ) : (
        <p className="hint small">Откроется WhatsApp с одним текстом{links.length ? `: ${links.join(', ')} — ${links.length > 1 ? 'ссылками' : 'ссылкой'}` : ''}.</p>
      ))}
      {send.error && <p className="error" role="alert">{errorText(send.error)}</p>}
      {look.error && <p className="error small" role="alert">{errorText(look.error)}</p>}
      {planSheet && planAll && <PlanSendSheet patient={a.patient} steps={planAll} onClose={() => setPlanSheet(false)} />}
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

/** Подсказка под строками: будет ли в конце «🎁 Приведите друга». */
function referralText(r: NonNullable<Preview['referral']>, telegram: boolean): string {
  if (r.added) return '🎁 В конце — «Приведите друга»: ссылка со скидкой другу'
  if (r.daysAgo != null) return `🎁 Приглашение друга — было ${r.daysAgo === 0 ? 'сегодня' : `${r.daysAgo} дн. назад`}, не добавим (не чаще раза в 30 дней)`
  if (telegram || r.bot) return '🎁 «Приведите друга» бот предложит после оценки ⭐4–5'
  return '🎁 «Приведите друга» не добавим'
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
