import type { PlanKind } from './planKinds'
import { WHY_NOTE, WHY_NOTE_LABEL, whyBlocks, type WhyLang } from './whyText'
import './whyTreat.css'

/**
 * «Почему удаляют этот зуб» / «Зачем лечить каналы»… (2026-12-17): короткие частые причины простыми словами под 3D-зубом —
 * врач показывает пациенту в кресле, пациент читает в своём плане. Есть заметка врача по зубу — она первой: это и есть
 * причина для этого зуба. Объяснять нечего (нет работ, только «другое лечение») — ничего не рисуем.
 */
export function WhyTreat({ number, kinds, note, lang = 'ru' }: {
  number: number; kinds: readonly PlanKind[]; note?: string | null; lang?: WhyLang
}) {
  const blocks = whyBlocks(number, kinds, lang)
  if (!blocks.length) return null
  const own = note?.trim()
  return (
    <section className="why-treat" aria-label={blocks.map((b) => b.title).join(', ')}>
      {own && <p className="why-treat-own"><b>{WHY_NOTE_LABEL[lang]}:</b> {own}</p>}
      {blocks.map((b) => (
        <div key={b.kind} className="why-treat-block">
          <h3>{b.title}</h3>
          <ul>{b.reasons.map((r) => <li key={r}>{r}</li>)}</ul>
        </div>
      ))}
      <p className="hint small why-treat-note">{WHY_NOTE[lang]}</p>
    </section>
  )
}
