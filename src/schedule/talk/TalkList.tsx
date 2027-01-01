import type { ReactNode } from 'react'

import { Select } from '../../layout/Select'
import { surfacesText, TOOTH_ENDO, TOOTH_STATES } from '../../medical/toothStates'
import { somText } from '../../lib/time'
import { prescriptionLine } from '../prescriptions'
import { visitWhen } from './savedText'
import type { Talk, TalkOp } from './useVisitTalk'

type Tooth = Talk['teeth'][number]
type Service = Talk['services'][number]

/** Своего кода у «без услуги» нет — сервер ждёт ноль. */
export const NO_SERVICE = '0'

/** «Пломба (О), каналы запломбированы · A2» — состояние зуба, которое встанет на карту. */
function toothText(t: Tooth): string {
  const surfaces = surfacesText(t.tooth, t.surfaces as Parameters<typeof surfacesText>[1])
  const state = `${TOOTH_STATES[t.state][0]}${surfaces ? ` (${surfaces})` : ''}`
  const canals = t.endo && t.endo !== 'NONE' ? TOOTH_ENDO[t.endo].toLowerCase() : null
  // «пломба, A2» у зуба «Пломба» — слово уже сказано состоянием
  const note = t.note?.split(', ').filter((w) => w.toLowerCase() !== TOOTH_STATES[t.state][0].toLowerCase()).join(', ')
  return [state, canals, note].filter(Boolean).join(' · ')
}

function serviceSum(s: Service): number | null {
  const price = s.priceSom ?? s.options.find((o) => o.id === s.serviceId)?.priceSom
  return price != null ? price * s.qty : null
}

/** Строка списка: что впишем и ✕ «не надо». */
function Row({ label, disabled, onDrop, children }: { label: string; disabled: boolean; onDrop: () => void; children: ReactNode }) {
  return (
    <li className="talk-row">
      <div className="talk-row-text">{children}</div>
      <button type="button" className="talk-drop" aria-label={`Не вписывать: ${label}`} title="Не вписывать" disabled={disabled} onClick={onDrop}>✕</button>
    </li>
  )
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="talk-group">
      <h4>{title}</h4>
      <ul>{children}</ul>
    </div>
  )
}

/**
 * «Впишу в карточку» — весь список сразу: врач видит, что поймёт карточка, ДО записи. Сначала услуги (деньги), потом зубы,
 * назначения, план и следующий визит, внизу — заметка словами врача. Лишнее — ✕, похожая услуга — выбором из прайса.
 */
export function TalkList({ talk: t, prices, disabled, onChange }: {
  talk: Talk
  /** Видит ли человек цены (ассистент — нет) */
  prices: boolean
  disabled: boolean
  onChange: (op: TalkOp, key: string, value: string | undefined, label: string) => void
}) {
  const drop = (key: string, label: string) => () => onChange('DROP', key, undefined, `Убрать: ${label}`)
  return (
    <div className="talk-list" role="group" aria-label="Впишу в карточку">
      {t.services.length > 0 && (
        <Group title={t.services.length > 1 ? 'Услуги' : 'Услуга'}>
          {t.services.map((s) => {
            const teeth = s.teeth.join(', ')
            const choose = s.options.length > 1 || s.serviceId == null
            const sum = prices ? serviceSum(s) : null
            const extra = [teeth, s.qty > 1 ? `× ${s.qty}` : null, sum != null ? somText(sum) : null, s.had ? 'уже в приёме' : null].filter(Boolean).join(' · ')
            return (
              <Row key={s.key} label={s.name} disabled={disabled} onDrop={drop(s.key, s.name)}>
                {choose ? (
                  <div className={s.serviceId == null ? 'talk-service is-open' : 'talk-service'}>
                    <Select aria-label={`Услуга: ${s.name}${teeth ? `, ${teeth}` : ''}`} value={s.serviceId ?? ''} disabled={disabled}
                      // Цена — рядом со строкой: в узком поле телефона её бы обрезало
                      valueLabel={s.serviceId == null ? undefined : s.options.find((o) => o.id === s.serviceId)?.name ?? s.name}
                      onChange={(e) => onChange('PICK', s.key, e.target.value, 'Другая услуга')}>
                      {s.serviceId == null && <option value="">{s.name}: выберите услугу…</option>}
                      {s.options.map((o) => <option key={o.id} value={o.id}>{o.name}{prices && o.priceSom != null ? ` · ${somText(o.priceSom)}` : ''}</option>)}
                      <option value={NO_SERVICE}>Без услуги</option>
                    </Select>
                    {extra && <span className="hint">{extra}</span>}
                  </div>
                ) : <><b>{s.name}</b>{extra && <span className="hint"> · {extra}</span>}</>}
              </Row>
            )
          })}
        </Group>
      )}
      {t.teeth.length > 0 && (
        <Group title={t.teeth.length > 1 ? 'Зубы' : 'Зуб'}>
          {t.teeth.map((x) => (
            <Row key={x.key} label={`зуб ${x.tooth}`} disabled={disabled} onDrop={drop(x.key, `зуб ${x.tooth}`)}>
              <b className="talk-tooth">{x.tooth}</b> {toothText(x)}
            </Row>
          ))}
        </Group>
      )}
      {t.prescriptions.length > 0 && (
        <Group title="Назначения">
          {t.prescriptions.map((r) => (
            <Row key={r.key} label={r.drug} disabled={disabled} onDrop={drop(r.key, r.drug)}>
              {prescriptionLine({ drug: r.drug, dose: r.dose, how: r.how, days: r.days })}
              {r.warning && <span className="talk-warning" role="alert">⚠️ {r.warning}</span>}
            </Row>
          ))}
        </Group>
      )}
      {t.plan.length > 0 && (
        <Group title="В план лечения">
          {t.plan.map((p) => (
            <Row key={p.key} label={p.title} disabled={disabled} onDrop={drop(p.key, p.title)}>
              {p.tooth != null && <><b className="talk-tooth">{p.tooth}</b> </>}{p.title}
              {prices && p.priceSom != null && <span className="hint"> · {somText(p.priceSom)}</span>}
            </Row>
          ))}
        </Group>
      )}
      {t.next && (
        <Group title="Следующий визит">
          <Row label="следующий визит" disabled={disabled} onDrop={drop(t.next.key, 'следующий визит')}>
            <b>{visitWhen(t.next)}</b>{t.next.why && <span className="hint"> · {t.next.why}</span>}
          </Row>
        </Group>
      )}
      {t.note.length > 0 && (
        <Group title="Заметка">
          <Row label="заметка" disabled={disabled} onDrop={drop('note', 'заметка')}>
            {t.note.map((n) => <p key={n.title}><span className="hint">{n.title}:</span> {n.text}</p>)}
          </Row>
        </Group>
      )}
      {t.missing.length > 0 && <p className="talk-missing hint small">В прайсе нет: {t.missing.join(', ')} — останется в заметке, без цены.</p>}
    </div>
  )
}
