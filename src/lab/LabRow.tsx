import type { MouseEvent } from 'react'

import { TalkBadge } from '../labtalk/LabTalk'
import { RowMenu, type MenuItem } from '../patients/CalmList'
import { somText, todayIn } from '../lib/time'
import type { LabOrder } from './api'
import { LAB_MARK, STATUS, dueDayText, dueText, fittingText, waiting, workDetail, workName, worksOf } from './text'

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
 * лаборатории», «Записать расход» и «⋯» с остальным. Просроченные и «срок сегодня» — с цветной полосой слева. Лаборатория не
 * указана (V574) — отправлять некому: вместо этих кнопок «Указать лабораторию».
 *
 * compact — в карточке приёма и «Деньгах» пациента: сначала сама работа, на виду только её шаг и «Заплатить», остальное — в «⋯».
 */
export function LabRow({ order: o, showPatient = true, showDoctor = true, compact = false, busy, actions }: {
  order: LabOrder
  showPatient?: boolean
  showDoctor?: boolean
  compact?: boolean
  busy?: boolean
  actions: LabActions
}) {
  const { onEdit, onStatus, onRework, onPay, onUnpay, onOpenPatient, onDelete, onSend, onLink, onRecord } = actions
  const b = badge(o)
  const noLab = o.labId == null
  const lab = o.labName ?? 'лаборатория не указана'
  const late = waiting(o) && o.overdue
  const today = waiting(o) && !o.overdue && o.dueOn === todayIn()
  const when = waiting(o) ? `срок ${dueDayText(o)}`
    : o.status === 'READY' && o.fittingAt && o.fittingStatus !== 'CANCELLED' ? `примерка ${fittingText(o.fittingAt)}` : null
  const meta = [
    showDoctor && !compact ? o.doctorName : null,
    o.fittingAt && o.fittingStatus !== 'CANCELLED' && waiting(o) ? `примерка ${fittingText(o.fittingAt)}` : null,
    o.status === 'REWORK' && o.reworkReason ? `переделка: ${o.reworkReason}` : null,
    o.labStatus && o.status !== 'FITTED' ? `лаборатория: ${(LAB_MARK[o.labStatus] ?? o.labStatus).toLowerCase()}` : null,
  ].filter(Boolean).join(' · ')
  const record = onRecord && o.canMoney && !o.paid && o.labPriceSom != null
  const owed = compact && onPay && o.canMoney && !o.paid && !record

  const status = <span className={`lab-badge ${b.tone}`}>{b.text}</span>
  const news = <TalkBadge n={o.unread} lang="ru" />

  const items: MenuItem[] = []
  if (onStatus && o.status === 'READY') items.push({ label: 'Ещё не пришла', onSelect: () => onStatus(o, 'SENT') })
  if (onStatus && o.status === 'FITTED') items.push({ label: 'Не установлена — вернуть в «Готово»', onSelect: () => onStatus(o, 'READY') })
  if (onSend && !noLab && (compact ? o.status !== 'FITTED' : o.status === 'READY')) items.push({ label: 'Отправить технику в WhatsApp', onSelect: () => onSend(o) })
  if (onLink && !noLab && compact && o.status !== 'FITTED') items.push({ label: 'Ссылка лаборатории', onSelect: () => onLink(o) })
  if (onEdit && noLab && (compact || !waiting(o))) items.push({ label: 'Указать лабораторию', onSelect: () => onEdit(o) })
  if (onRework && !waiting(o)) items.push({ label: 'Переделка…', onSelect: () => onRework(o) })
  if (onEdit) items.push({ label: 'Изменить', onSelect: () => onEdit(o) })
  // Цены нет — окно оплаты сначала спросит её
  if (onPay && o.canMoney && !o.paid && !owed) items.push({ label: 'Оплатить технику…', onSelect: () => onPay(o) })
  if (onUnpay && o.canMoney && o.paid) items.push({ label: 'Отменить оплату', onSelect: () => onUnpay(o) })
  if (onOpenPatient && showPatient) items.push({ label: 'Открыть пациента', onSelect: () => onOpenPatient(o.patientId) })
  if (onDelete && o.canDelete) items.push({ label: 'Удалить', tone: 'bad', onSelect: () => onDelete(o) })

  // Нажимается вся карточка (владелец 2026-12-30: «не понятно, что можно нажать»): кнопки внутри — сами по себе; с клавиатуры — имя и «Подробнее»
  const openCard = (e: MouseEvent<HTMLLIElement>) => {
    if (!onEdit || (e.target as HTMLElement).closest('button, a, input, [role=menu]') || window.getSelection()?.toString()) return
    onEdit(o)
  }

  return (
    <li onClick={openCard} className={['lab-card', onEdit && 'opens', late && 'late', today && 'today', o.status === 'FITTED' && 'done'].filter(Boolean).join(' ')}>
      <div className="lab-card-head">
        <button type="button" className="lab-card-open" disabled={!onEdit} onClick={() => onEdit?.(o)} aria-label={`Открыть заказ: ${o.work}`}>
          {compact && worksOf(o).map((w, i) => (
            <span key={i}><strong>{workName(w)}{w.teeth ? ` ${w.teeth}` : ''}</strong>{workDetail(w) && <span className="lab-card-detail">, {workDetail(w)}</span>}</span>
          ))}
          <span className="lab-card-title">
            {compact ? <>{status} </> : <><strong className="num">{o.patientCode}</strong> · </>}
            {lab}{when && <> · <span className="nowrap">{when}</span></>}{news}
          </span>
          {showPatient && <span className="lab-card-patient">{o.patientName}</span>}
        </button>
        {!compact && status}
      </div>
      {!compact && (
        <ul className="lab-card-works" aria-label="Работы">
          {worksOf(o).map((w, i) => (
            <li key={i}>
              <strong>{workName(w)}{w.teeth ? ` ${w.teeth}` : ''}</strong>
              {[w.quantity != null ? `${w.quantity} шт.` : null, workDetail(w), w.shade ? `цвет ${w.shade}` : null]
                .filter(Boolean).map((t) => <span key={t} className="lab-card-detail"> · {t}</span>)}
            </li>
          ))}
        </ul>
      )}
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
        {onEdit && noLab && !compact && waiting(o) && (
          <button type="button" className="btn small" onClick={() => onEdit(o)} aria-label={`Указать лабораторию: ${o.work}`}>Указать лабораторию</button>
        )}
        {onSend && !noLab && !compact && waiting(o) && (
          <button type="button" className="btn small" data-tone="wa" onClick={() => onSend(o)}>Отправить в WhatsApp</button>
        )}
        {onLink && !noLab && !compact && o.status !== 'FITTED' && (
          <button type="button" className="btn small" onClick={() => onLink(o)}>Ссылка лаборатории</button>
        )}
        {owed && <button type="button" className="btn small" onClick={() => onPay(o)} aria-label={`Заплатить технику: ${o.work}`}>Заплатить</button>}
        {record && (
          <button type="button" className="btn small" onClick={() => onRecord(o)}>Записать расход · {somText(o.labPriceSom!)}</button>
        )}
        {onEdit && (
          <button type="button" className="link lab-card-more" onClick={() => onEdit(o)} aria-label={`Подробнее: ${o.work}`}>Подробнее <span aria-hidden="true">›</span></button>
        )}
        {items.length > 0 && <RowMenu label={`Ещё: ${o.work}`} items={items} />}
      </div>
    </li>
  )
}
