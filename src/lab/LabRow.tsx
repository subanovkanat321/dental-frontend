import { RowMenu, type MenuItem } from '../patients/CalmList'
import { somText, todayIn } from '../lib/time'
import type { LabOrder } from './api'
import { KINDS, LAB_MARK, STATUS, dayText, dueText, fittingText, waiting, worksOf, type LabWork } from './text'

/** Что можно сделать с заказом из карточки — общие для раздела и карточки пациента. */
export type LabActions = {
  onEdit?: (o: LabOrder) => void
  onStatus?: (o: LabOrder, status: LabOrder['status']) => void
  onRework?: (o: LabOrder) => void
  onPay?: (o: LabOrder) => void
  onUnpay?: (o: LabOrder) => void
  onOpenPatient?: (patientId: number) => void
  onDelete?: (o: LabOrder) => void
  /** «Отправить в WhatsApp» — заказ-наряд с новой ссылкой (LabSend) */
  onSend?: (o: LabOrder) => void
  /** «Ссылка лаборатории» — новая ссылка, скопировать (LabSend, mode link) */
  onLink?: (o: LabOrder) => void
  /** «Записать расход» по сумме, которую указала лаборатория (PayDialog fromLab) */
  onRecord?: (o: LabOrder) => void
}

/** Вид работы словами: «Коронка», у «Другое» — что именно. */
function kindName(w: LabWork): string {
  if (w.kind === 'OTHER') return w.kindNote ?? 'Другое'
  return KINDS.find(([k]) => k === w.kind)?.[1] ?? w.kind
}

/** Статус бейджем справа: просрочено — красным, срок сегодня — жёлтым, остальное — словом статуса. */
function badge(o: LabOrder): { text: string; tone: string } {
  if (waiting(o) && o.overdue) return { text: dueText(o), tone: 'lab-due overdue' }
  if (waiting(o) && o.dueOn === todayIn()) return { text: 'срок сегодня', tone: 'lab-due today' }
  return { text: STATUS[o.status], tone: `s-${o.status.toLowerCase()}` }
}

/**
 * Заказ одной цельной карточкой (2026-12-07, владелец: «список — бардак»): шапка «П-0012 · Дент-Лаб · срок» и бейдж статуса
 * справа; внутри — пациент (для клиники), работы строками (зубы, количество, материал, цвет), врач, примерка, отметка
 * лаборатории и сумма; внизу — действия: «Пришла» / «Установлено», «Отправить в WhatsApp» (зелёная), «Ссылка
 * лаборатории», «Записать расход» и «⋯» с остальным. Просроченные и «срок сегодня» — с цветной полосой слева.
 */
export function LabRow({ order: o, showPatient = true, showDoctor = true, busy, actions }: {
  order: LabOrder
  showPatient?: boolean
  showDoctor?: boolean
  busy?: boolean
  actions: LabActions
}) {
  const { onEdit, onStatus, onRework, onPay, onUnpay, onOpenPatient, onDelete, onSend, onLink, onRecord } = actions
  const b = badge(o)
  const late = waiting(o) && o.overdue
  const today = waiting(o) && !o.overdue && o.dueOn === todayIn()
  const when = waiting(o) ? `срок ${dayText(o.dueOn)}`
    : o.status === 'READY' && o.fittingAt && o.fittingStatus !== 'CANCELLED' ? `примерка ${fittingText(o.fittingAt)}` : null
  const meta = [
    showDoctor ? o.doctorName : null,
    o.fittingAt && o.fittingStatus !== 'CANCELLED' && waiting(o) ? `примерка ${fittingText(o.fittingAt)}` : null,
    o.status === 'REWORK' && o.reworkReason ? `переделка: ${o.reworkReason}` : null,
    o.labStatus && o.status !== 'FITTED' ? `лаборатория: ${(LAB_MARK[o.labStatus] ?? o.labStatus).toLowerCase()}` : null,
  ].filter(Boolean).join(' · ')
  const record = onRecord && o.canMoney && !o.paid && o.labPriceSom != null

  const items: MenuItem[] = []
  if (onStatus && o.status === 'READY') items.push({ label: 'Ещё не пришла', onSelect: () => onStatus(o, 'SENT') })
  if (onStatus && o.status === 'FITTED') items.push({ label: 'Не установлена — вернуть в «Готово»', onSelect: () => onStatus(o, 'READY') })
  if (onSend && !waiting(o) && o.status !== 'FITTED') items.push({ label: 'Отправить технику в WhatsApp', onSelect: () => onSend(o) })
  if (onRework && !waiting(o)) items.push({ label: 'Переделка…', onSelect: () => onRework(o) })
  if (onEdit) items.push({ label: 'Изменить', onSelect: () => onEdit(o) })
  // Цены нет — окно оплаты сначала спросит её
  if (onPay && o.canMoney && !o.paid) items.push({ label: 'Оплатить технику…', onSelect: () => onPay(o) })
  if (onUnpay && o.canMoney && o.paid) items.push({ label: 'Отменить оплату', onSelect: () => onUnpay(o) })
  if (onOpenPatient && showPatient) items.push({ label: 'Открыть пациента', onSelect: () => onOpenPatient(o.patientId) })
  if (onDelete && o.canDelete) items.push({ label: 'Удалить', tone: 'bad', onSelect: () => onDelete(o) })

  return (
    <li className={['lab-card', late && 'late', today && 'today', o.status === 'FITTED' && 'done'].filter(Boolean).join(' ')}>
      <div className="lab-card-head">
        <button type="button" className="lab-card-open" disabled={!onEdit} onClick={() => onEdit?.(o)} aria-label={`Открыть заказ: ${o.work}`}>
          <span className="lab-card-title"><strong className="num">{o.patientCode}</strong> · {o.labName}{when && <> · <span className="nowrap">{when}</span></>}</span>
          {showPatient && <span className="lab-card-patient">{o.patientName}</span>}
        </button>
        <span className={`lab-badge ${b.tone}`}>{b.text}</span>
      </div>
      <ul className="lab-card-works" aria-label="Работы">
        {worksOf(o).map((w, i) => (
          <li key={i}>
            <strong>{kindName(w)}{w.teeth ? ` ${w.teeth}` : ''}</strong>
            {[w.quantity != null ? `${w.quantity} шт.` : null, w.kind !== 'OTHER' ? w.kindNote : null, w.shade ? `цвет ${w.shade}` : null]
              .filter(Boolean).map((t) => <span key={t} className="lab-card-detail"> · {t}</span>)}
          </li>
        ))}
      </ul>
      {meta && <p className="lab-card-meta">{meta}</p>}
      {(o.priceSom != null || o.labPriceSom != null) && (
        <p className="lab-card-sum">
          {o.priceSom != null && <>Сумма: <strong className="num">{somText(o.priceSom)}</strong>{o.paid ? ' · оплачено' : ''}</>}
          {o.priceSom == null && o.labPriceSom != null && <>От лаборатории: <strong className="num">{somText(o.labPriceSom)}</strong></>}
        </p>
      )}
      <div className="lab-card-actions">
        {onStatus && waiting(o) && (
          <button type="button" className="btn small" disabled={busy} onClick={() => onStatus(o, 'READY')} aria-label={`Пришла: ${o.work}`}>Пришла</button>
        )}
        {onStatus && o.status === 'READY' && (
          <button type="button" className="btn small" disabled={busy} onClick={() => onStatus(o, 'FITTED')} aria-label={`Установлено: ${o.work}`}>Установлено</button>
        )}
        {onSend && waiting(o) && (
          <button type="button" className="btn small" data-tone="wa" onClick={() => onSend(o)}>Отправить в WhatsApp</button>
        )}
        {onLink && o.status !== 'FITTED' && (
          <button type="button" className="btn small" onClick={() => onLink(o)}>Ссылка лаборатории</button>
        )}
        {record && (
          <button type="button" className="btn small" onClick={() => onRecord(o)}>Записать расход · {somText(o.labPriceSom!)}</button>
        )}
        {items.length > 0 && <RowMenu label={`Ещё: ${o.work}`} items={items} />}
      </div>
    </li>
  )
}
