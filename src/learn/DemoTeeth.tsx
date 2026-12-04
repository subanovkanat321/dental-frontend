import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

import { useBack } from '../lib/back'
import { somText } from '../lib/time'
import { ToothArch, type ArchInfo, type ArchTexts } from '../medical/ToothArch'
import { ToothLegendItem } from '../medical/ToothGlyph'
import type { Dentition } from '../medical/dentition'
import { hasCanals, type Surface, type ToothEndo, type ToothState } from '../medical/toothStates'
import type { L, Lang } from './catalog'
import './learn.css'

/**
 * «Зубы и план — пример» (раздел «Для пациента»): та же «Дуга», что в медкарте пациента (medical/ToothArch — зубы-картинки
 * сверху, состояние на зубе, номер этапа плана), и план лечения по этапам с ценами — на вымышленных данных, чтобы врач
 * показал на ТВ или планшете, как выглядит план, ещё до карточки конкретного пациента (владелец 2026-12-04).
 *
 * Только в памяти: ни одного запроса к API, ничего не сохраняется. Врач нажимает зубы — подсвечиваются (и их строки
 * в плане); выбранным зубам можно на ходу поставить другое состояние, «Сбросить» вернёт пример. «Взрослый / Ребёнок» —
 * постоянные или молочные зубы, у каждого свой пример. RU / KG — подписи для пациента. F — весь экран, Esc — снять
 * выбор, ещё раз — закрыть. Отдельный чанк (React.lazy в LearnPage).
 */

type Mode = 'adult' | 'child'
type DemoTooth = { state: ToothState; endo?: ToothEndo; surfaces?: Surface[] }
type DemoTeethMap = Record<number, DemoTooth>
type Item = { tooth: number | null; title: L; price: number }
type Stage = { n: number; title: L; items: Item[] }

/** Вымышленный пример: не данные пациента. Цены условные, в сомах. */
const DEMO: Record<Mode, { dentition: Dentition; teeth: DemoTeethMap; plan: Stage[] }> = {
  adult: {
    dentition: 'PERMANENT',
    teeth: {
      17: { state: 'FILLING' },
      16: { state: 'CROWN', endo: 'CANALS_FILLED' },
      14: { state: 'IMPLANT' },
      25: { state: 'FILLING', surfaces: ['M', 'O'] },
      26: { state: 'FILLING', endo: 'CANALS_FILLED' },
      36: { state: 'CARIES' },
      46: { state: 'MISSING' },
      47: { state: 'CARIES' },
      38: { state: 'MISSING' },
    },
    plan: [
      { n: 1, title: { ru: 'Лечение кариеса', ky: 'Кариести дарылоо' }, items: [
        { tooth: 36, title: { ru: 'Лечение кариеса, пломба', ky: 'Кариести дарылоо, пломба' }, price: 3500 },
        { tooth: 47, title: { ru: 'Лечение кариеса, пломба', ky: 'Кариести дарылоо, пломба' }, price: 3500 },
      ] },
      { n: 2, title: { ru: 'Коронка', ky: 'Коронка' }, items: [
        { tooth: 26, title: { ru: 'Коронка из диоксида циркония', ky: 'Цирконий диоксидинен коронка' }, price: 18000 },
      ] },
      { n: 3, title: { ru: 'Имплант', ky: 'Имплант' }, items: [
        { tooth: 46, title: { ru: 'Имплант', ky: 'Имплант' }, price: 45000 },
        { tooth: 46, title: { ru: 'Коронка на имплант', ky: 'Имплантка коронка' }, price: 22000 },
      ] },
    ],
  },
  child: {
    dentition: 'PRIMARY',
    teeth: {
      54: { state: 'CARIES' },
      64: { state: 'CARIES' },
      51: { state: 'MISSING' },
      75: { state: 'FILLING' },
      84: { state: 'CARIES' },
      85: { state: 'CROWN', endo: 'PULP_REMOVED' },
    },
    plan: [
      { n: 1, title: { ru: 'Лечение кариеса', ky: 'Кариести дарылоо' }, items: [
        { tooth: 54, title: { ru: 'Лечение кариеса, пломба', ky: 'Кариести дарылоо, пломба' }, price: 2500 },
        { tooth: 64, title: { ru: 'Лечение кариеса, пломба', ky: 'Кариести дарылоо, пломба' }, price: 2500 },
      ] },
      { n: 2, title: { ru: 'Лечение пульпита', ky: 'Пульпитти дарылоо' }, items: [
        { tooth: 84, title: { ru: 'Лечение пульпита (пульпотомия)', ky: 'Пульпитти дарылоо (пульпотомия)' }, price: 4500 },
      ] },
      { n: 3, title: { ru: 'Профилактика', ky: 'Алдын алуу' }, items: [
        { tooth: null, title: { ru: 'Покрытие зубов фтором', ky: 'Тиштерди фтор менен каптоо' }, price: 1500 },
      ] },
    ],
  },
}

const UI = {
  title: { ru: 'Зубы и план — пример', ky: 'Тиштер жана план — үлгү' },
  example: { ru: 'Пример — не реальный пациент', ky: 'Үлгү — чыныгы пациент эмес' },
  who: { ru: 'Чьи зубы', ky: 'Кимдин тиштери' },
  adult: { ru: 'Взрослый', ky: 'Чоң киши' },
  child: { ru: 'Ребёнок', ky: 'Бала' },
  reset: { ru: 'Сбросить', ky: 'Баштапкы абал' },
  plan: { ru: 'План лечения', ky: 'Дарылоо планы' },
  stage: { ru: 'Этап', ky: 'этап' },
  stageTotal: { ru: 'Итого за этап', ky: 'Этап боюнча жалпы' },
  total: { ru: 'Всего', ky: 'Баары' },
  hint: { ru: 'Нажмите на зуб — он подсветится', ky: 'Тишти басыңыз — ал белгиленет' },
  picked: { ru: 'Выбрано', ky: 'Тандалды' },
  clear: { ru: 'Снять выбор', ky: 'Тандоону алуу' },
  show: { ru: 'Показать как', ky: 'Кандай көрсөтүү' },
  canals: { ru: 'Каналы', ky: 'Каналдар' },
  note: { ru: 'Цены условные. Ничего не сохраняется.', ky: 'Баалар шарттуу. Эч нерсе сакталбайт.' },
  full: { ru: 'Во весь экран', ky: 'Толук экран' },
  close: { ru: 'Закрыть', ky: 'Жабуу' },
  inPlan: { ru: 'в плане', ky: 'планда' },
} satisfies Record<string, L>

const STATE_TEXT: Record<ToothState, L> = {
  HEALTHY: { ru: 'Здоров', ky: 'Дени сак' },
  CARIES: { ru: 'Кариес', ky: 'Кариес' },
  TREATING: { ru: 'Лечится', ky: 'Дарыланууда' },
  FILLING: { ru: 'Пломба', ky: 'Пломба' },
  CROWN: { ru: 'Коронка', ky: 'Коронка' },
  IMPLANT: { ru: 'Имплант', ky: 'Имплант' },
  MISSING: { ru: 'Нет зуба', ky: 'Тиш жок' },
}
const ENDO_TEXT: Record<Exclude<ToothEndo, 'NONE'>, L> = {
  PULP_REMOVED: { ru: 'пульпа удалена', ky: 'пульпа алынган' },
  CANALS_FILLED: { ru: 'каналы запломбированы', ky: 'каналдар пломбаланган' },
}
const ARCH_TEXTS: Record<Lang, Omit<ArchTexts, 'hint'>> = {
  ru: { jaw: 'Челюсть', upper: 'Верхняя', lower: 'Нижняя', both: 'Обе', right: 'ПРАВАЯ', left: 'ЛЕВАЯ' },
  ky: { jaw: 'Жаак', upper: 'Үстүңкү', lower: 'Астыңкы', both: 'Экөө тең', right: 'ОҢ', left: 'СОЛ' },
}
const JAWS: Record<Lang, readonly [string, string]> = {
  ru: ['Верхняя челюсть', 'Нижняя челюсть'],
  ky: ['Үстүңкү жаак', 'Астыңкы жаак'],
}
/** Что можно поставить зубу на показе: «Лечится» — рабочий статус врача, пациенту не нужен. */
const EDIT_STATES: ToothState[] = ['HEALTHY', 'CARIES', 'FILLING', 'CROWN', 'IMPLANT', 'MISSING']

const toothText = (n: number, lang: Lang) => (lang === 'ky' ? `${n}-тиш` : `Зуб ${n}`)
const stageText = (n: number, lang: Lang) => (lang === 'ky' ? `${n}-${UI.stage.ky}` : `${UI.stage.ru} ${n}`)

function fresh(): Record<Mode, DemoTeethMap> {
  return { adult: { ...DEMO.adult.teeth }, child: { ...DEMO.child.teeth } }
}

export default function DemoTeeth({ onClose }: { onClose: () => void }) {
  const [lang, setLang] = useState<Lang>('ru')
  const [mode, setMode] = useState<Mode>('adult')
  const [teeth, setTeeth] = useState(fresh)
  const [picked, setPicked] = useState<number[]>([])
  const root = useRef<HTMLDivElement>(null)
  useBack(onClose)

  const demo = DEMO[mode]
  const map = teeth[mode]
  // Номер этапа на зубе — первый этап, где он есть (как у пациента в его плане)
  const stageOf = new Map<number, number>()
  for (const st of demo.plan) for (const it of st.items) if (it.tooth != null && !stageOf.has(it.tooth)) stageOf.set(it.tooth, st.n)
  const total = demo.plan.reduce((sum, st) => sum + st.items.reduce((s, it) => s + it.price, 0), 0)

  const toggle = useCallback((n: number) => setPicked((p) => (p.includes(n) ? p.filter((x) => x !== n) : [...p, n])), [])
  const reset = () => {
    setTeeth(fresh())
    setPicked([])
  }
  const switchMode = (m: Mode) => {
    setMode(m)
    setPicked([])
  }
  const setState = (state: ToothState) => setTeeth((all) => {
    const next = { ...all[mode] }
    for (const n of picked) {
      const old = next[n]
      next[n] = { state, endo: hasCanals(state) ? old?.endo : undefined }
    }
    return { ...all, [mode]: next }
  })
  const canalsOn = picked.length > 0 && picked.every((n) => map[n]?.endo === 'CANALS_FILLED')
  const canCanals = picked.some((n) => hasCanals(map[n]?.state ?? 'HEALTHY'))
  const toggleCanals = () => setTeeth((all) => {
    const next = { ...all[mode] }
    for (const n of picked) {
      const old = next[n] ?? { state: 'HEALTHY' as ToothState }
      if (hasCanals(old.state)) next[n] = { ...old, endo: canalsOn ? undefined : 'CANALS_FILLED' }
    }
    return { ...all, [mode]: next }
  })

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'f' || e.key === 'F' || e.key === 'а' || e.key === 'А') toggleFull(root.current)
      else if (e.key === 'Escape') {
        if (picked.length) setPicked([])
        else onClose()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [picked.length, onClose])

  useEffect(() => {
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    root.current?.focus()
    return () => {
      document.body.style.overflow = prev
      if (document.fullscreenElement) void document.exitFullscreen?.().catch(() => undefined)
    }
  }, [])

  const describe = (n: number): string => {
    const t = map[n]
    const state = t?.state ?? 'HEALTHY'
    const endo = t?.endo && t.endo !== 'NONE' && hasCanals(state) ? ENDO_TEXT[t.endo][lang] : null
    const st = stageOf.get(n)
    return [toothText(n, lang), STATE_TEXT[state][lang] + (endo ? `, ${endo}` : ''), st ? `${UI.inPlan[lang]}: ${stageText(st, lang).toLowerCase()}` : null]
      .filter(Boolean).join(' · ')
  }
  const info = (n: number): ArchInfo => {
    const t = map[n]
    const label = describe(n)
    const st = stageOf.get(n)
    return { state: t?.state ?? 'HEALTHY', surfaces: t?.surfaces, endo: t?.endo, label, title: label, count: st, highlight: st != null }
  }
  const sorted = [...picked].sort((a, b) => a - b)
  const pickedStates = new Set(picked.map((n) => map[n]?.state ?? 'HEALTHY'))

  return createPortal(
    <div ref={root} className="tdemo" role="dialog" aria-modal aria-label={UI.title[lang]} tabIndex={-1} lang={lang}>
      <header className="tdemo-top">
        <div className="tdemo-head">
          <h2>{UI.title[lang]}</h2>
          <span className="tdemo-badge">{UI.example[lang]}</span>
        </div>
        <div className="segments tdemo-who" role="group" aria-label={UI.who[lang]}>
          <button type="button" aria-pressed={mode === 'adult'} onClick={() => switchMode('adult')}>{UI.adult[lang]}</button>
          <button type="button" aria-pressed={mode === 'child'} onClick={() => switchMode('child')}>{UI.child[lang]}</button>
        </div>
        <div className="segments tdemo-lang" role="group" aria-label="Тил / Язык">
          <button type="button" aria-pressed={lang === 'ru'} onClick={() => setLang('ru')}>RU</button>
          <button type="button" aria-pressed={lang === 'ky'} onClick={() => setLang('ky')}>KG</button>
        </div>
        <button type="button" className="btn" onClick={reset}>↺ {UI.reset[lang]}</button>
        {typeof document.documentElement.requestFullscreen === 'function' && (
          <button type="button" className="btn tdemo-icon tdemo-full" onClick={() => toggleFull(root.current)} aria-label={UI.full[lang]} title={`${UI.full[lang]} (F)`}>
            <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3 8V3h5M12 3h5v5M17 12v5h-5M8 17H3v-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
          </button>
        )}
        <button type="button" className="btn tdemo-icon" onClick={onClose} aria-label={UI.close[lang]}>✕</button>
      </header>
      <div className="tdemo-body">
        <section className="tdemo-arch" aria-label={UI.title[lang]}>
          <ToothArch key={mode} dentition={demo.dentition} teeth={Object.entries(map).map(([n, t]) => ({ number: Number(n), state: t.state }))}
            info={info} picked={picked} multi={false} onTap={toggle} jawLabels={JAWS[lang]} initialJaw="both"
            texts={{ ...ARCH_TEXTS[lang], hint: UI.hint[lang] }} />
          <div className={picked.length ? 'tdemo-edit active' : 'tdemo-edit'} aria-live="polite">
            {picked.length === 0 ? (
              <p className="tdemo-legend">
                {[...new Set(Object.values(map).map((t) => t.state))].map((s) => <ToothLegendItem key={s} state={s} label={STATE_TEXT[s][lang]} />)}
                {Object.values(map).some((t) => t.endo === 'CANALS_FILLED') && <ToothLegendItem state="HEALTHY" endo="CANALS_FILLED" label={ENDO_TEXT.CANALS_FILLED[lang]} />}
              </p>
            ) : (
              <>
                <div className="tdemo-edit-head">
                  <span>{UI.picked[lang]}: <b className="num">{sorted.join(', ')}</b></span>
                  <button type="button" className="link" onClick={() => setPicked([])}>{UI.clear[lang]}</button>
                </div>
                <div className="tdemo-states" role="group" aria-label={UI.show[lang]}>
                  {EDIT_STATES.map((s) => (
                    <button key={s} type="button" className="tdemo-state" aria-pressed={pickedStates.size === 1 && pickedStates.has(s)} onClick={() => setState(s)}>
                      <ToothLegendItem state={s} label={STATE_TEXT[s][lang]} />
                    </button>
                  ))}
                  <button type="button" className="tdemo-state" aria-pressed={canalsOn} disabled={!canCanals} onClick={toggleCanals}>
                    <ToothLegendItem state="HEALTHY" endo="CANALS_FILLED" label={UI.canals[lang]} />
                  </button>
                </div>
              </>
            )}
          </div>
        </section>
        <section className="tdemo-plan" aria-label={UI.plan[lang]}>
          <h3>{UI.plan[lang]}</h3>
          {demo.plan.map((st) => {
            const sum = st.items.reduce((s, it) => s + it.price, 0)
            return (
              <section key={st.n} className="tdemo-stage" aria-label={stageText(st.n, lang)}>
                <h4><span className="tdemo-stage-n" aria-hidden="true">{st.n}</span>{stageText(st.n, lang)} · {st.title[lang]}</h4>
                <ul>
                  {st.items.map((it, i) => {
                    const on = it.tooth != null && picked.includes(it.tooth)
                    const body = (
                      <>
                        <span>{it.tooth != null && <b>{toothText(it.tooth, lang)} · </b>}{it.title[lang]}</span>
                        <span className="num nowrap">{somText(it.price)}</span>
                      </>
                    )
                    return (
                      <li key={i} className={on ? 'on' : undefined}>
                        {it.tooth != null
                          ? <button type="button" aria-pressed={on} onClick={() => toggle(it.tooth!)}>{body}</button>
                          : <div>{body}</div>}
                      </li>
                    )
                  })}
                </ul>
                {st.items.length > 1 && <p className="tdemo-sub">{UI.stageTotal[lang]}: <b className="num">{somText(sum)}</b></p>}
              </section>
            )
          })}
          <p className="tdemo-total">{UI.total[lang]}: <b className="num">{somText(total)}</b></p>
          <p className="hint small">{UI.example[lang]}. {UI.note[lang]}</p>
        </section>
      </div>
    </div>,
    document.body,
  )
}

function toggleFull(el: HTMLElement | null) {
  if (document.fullscreenElement) void document.exitFullscreen?.().catch(() => undefined)
  else void el?.requestFullscreen?.().catch(() => undefined)
}
