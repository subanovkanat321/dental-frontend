import { useRef, type ReactNode } from 'react'

import { applyTemplate, MAX_LENGTH, templateProblems, usesVariable } from '../lib/reminderTemplate'
import './reminder.css'

/** Переменная шаблона: имя в скобках и что подставится (подсказка у кнопки «＋ имя»). */
export type TemplateVariable = readonly [name: string, title: string]

/** Без этой переменной текст не имеет смысла: «Нет {сумма} — пациент не узнает, сколько оплатить». */
export type RequiredVariable = { name: string; warning: string }

/**
 * Один редактор для всех текстов клиники пациентам (2026-11-30, владелец: «сделай удобнее, но просто»): «Напоминание о
 * приёме», «Напоминание о долге». Что умеет:
 * - вставить переменную кнопкой «＋ имя» — в место курсора, курсор встаёт после неё;
 * - «Как увидит пациент» — сразу под полем, на вымышленном пациенте: вместо {имя} — «Айгуль» (свой предпросмотр —
 *   `preview`, у напоминания их два: бот и WhatsApp);
 * - «Вернуть стандартный текст» — одной кнопкой;
 * - проверка: неизвестная переменная ({имяя}) и незакрытая скобка ({имя) — понятным сообщением, сохранить нельзя;
 *   без нужной переменной (`required`) — мягкое предупреждение;
 * - счётчик знаков — когда до предела (1000, как на сервере) осталось мало.
 */
export function TemplateEditor({ label, value, onChange, standard, variables, sample, required = [], preview, placeholder, rows = 6, resetTo }: {
  label: string
  value: string
  onChange: (value: string) => void
  /** Стандартный текст — с ним сравниваем «Вернуть стандартный текст» и показываем предпросмотр пустого поля */
  standard: string
  variables: readonly TemplateVariable[]
  /** Вымышленные значения переменных для предпросмотра */
  sample: Record<string, string | null | undefined>
  required?: RequiredVariable[]
  /** Свой предпросмотр вместо стандартного пузыря */
  preview?: ReactNode
  placeholder?: string
  rows?: number
  /** Чем заменить текст по «Вернуть стандартный текст» (кыргызский — пусто: уйдёт стандартный); по умолчанию — standard */
  resetTo?: string
}) {
  const field = useRef<HTMLTextAreaElement>(null)
  const names = variables.map(([name]) => name)
  const reset = resetTo ?? standard
  const insert = (name: string) => {
    const el = field.current
    const token = `{${name}}`
    const start = el?.selectionStart ?? value.length
    const end = el?.selectionEnd ?? value.length
    onChange(value.slice(0, start) + token + value.slice(end))
    // Курсор — сразу после вставленной переменной: можно печатать дальше
    requestAnimationFrame(() => {
      el?.focus()
      el?.setSelectionRange(start + token.length, start + token.length)
    })
  }
  const check = templateProblems(value, names)
  const length = value.trim().length
  const missing = value.trim() ? required.filter((r) => !usesVariable(value, r.name as never)) : []
  const shown = applyTemplate(value.trim() || standard, sample, names)
  return (
    <div className="template-editor">
      <label className="field">
        <span>{label}</span>
        <textarea ref={field} rows={rows} value={value} placeholder={placeholder ?? standard}
          aria-invalid={check.invalid} onChange={(e) => onChange(e.target.value)} />
      </label>
      <div className="reminder-vars" role="group" aria-label="Вставить переменную">
        {variables.map(([name, title]) => (
          <button key={name} type="button" className="chip" title={`${title} — вставится {${name}}`}
            onClick={() => insert(name)}>＋ {name}</button>
        ))}
      </div>
      {check.unknown.length > 0 && (
        <p className="error" role="alert">
          {check.unknown.length === 1 ? 'Tish не знает переменную ' : 'Tish не знает переменные '}{check.unknown.map((v) => `{${v}}`).join(', ')} —
          {' '}пациент увидит скобки как есть. Проверьте написание или вставьте кнопкой: {names.map((v) => `«＋ ${v}»`).join(', ')}.
        </p>
      )}
      {check.broken && (
        <p className="error" role="alert">Скобка не закрыта: «{check.broken}». Переменную лучше вставлять кнопкой «＋ …» — так скобки будут правильные.</p>
      )}
      {missing.map((r) => <p key={r.name} className="reminder-warning" role="status">{r.warning}</p>)}
      {check.tooLong
        ? <p className="error num" role="alert">Слишком длинно: {length} из {MAX_LENGTH} знаков — сократите текст.</p>
        : length > MAX_LENGTH * 0.8 && <p className="hint small num">{length} из {MAX_LENGTH} знаков</p>}
      <div className="actions">
        <button type="button" className="btn" disabled={value.trim() === reset.trim()} onClick={() => onChange(reset)}>Вернуть стандартный текст</button>
      </div>
      <section className="template-preview" aria-label="Как увидит пациент">
        <h3>Как увидит пациент</h3>
        {preview ?? <p className="reminder-bubble">{shown}</p>}
        <p className="hint small">Пример на вымышленном пациенте: {variables.filter(([n]) => sample[n]).slice(0, 3)
          .map(([n]) => `{${n}} → «${sample[n]}»`).join(', ')}.</p>
      </section>
    </div>
  )
}
