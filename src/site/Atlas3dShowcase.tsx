import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'

import { CARIES_STAGES, MODE_STEPS, PARTS, WISDOM, type AtlasMode, type PartId } from '../atlas/content'
import type { AtlasEngine, ScreenPoint } from '../atlas/engine/engine'
import { atlasLabels, type ShownLabel } from '../atlas/labels'
import { ARCH_STEPS, BRACES_STEPS } from '../atlas/procedures'
import { hasWebGL } from '../atlas/webgl'
import './atlasShowcase.css'

/** Сцена витрины: что показать, метки на модели и подпись (у сцены с шагами подпись идёт за роликом). */
interface Scene {
  id: string
  chip: string
  /** Подпись без шагов; у сцены с шагами — название перед шагом. */
  text: string
  steps?: readonly { ru: string }[]
  /** Сколько показывать при автопоказе, секунд. */
  hold: number
  labels: ShownLabel[]
  show(e: AtlasEngine): void
}

const NERVE_WISDOM = WISDOM.find((w) => w.id === 'nerve') ?? WISDOM[0]!

const tooth = (mode: AtlasMode) => (e: AtlasEngine) => { e.setView('tooth'); e.setMode(mode) }
/** Метки разреза — только главные части (все 9 на витрине налезают друг на друга). */
const toothLabels = (mode: AtlasMode, parts: readonly PartId[]) =>
  atlasLabels('tooth', mode, null, 'vertical', 'ru', true).filter((l) => l.part && parts.includes(l.part))

/**
 * Тексты — те же, что видит пациент в атласе CRM (content.ts, procedures.ts): на сайте не обещаем того, чего в атласе нет.
 */
const SCENES: readonly Scene[] = [
  // Сначала — самое эффектное: вся челюсть (владелец 2026-12-18: «первым стоит зуб в разрезе, почти никто не переключит
  // на полные челюсти»); дальше — от целой челюсти к одному зубу
  { id: 'braces', chip: 'Брекеты', hold: 12, labels: [],
    show: (e) => { e.setOrtho('braces'); e.setView('braces') }, steps: BRACES_STEPS.braces, text: 'Брекеты' },
  { id: 'arch', chip: 'Импланты на всю челюсть', hold: 12, labels: atlasLabels('arch', 'healthy', null, 'vertical', 'ru', true),
    show: (e) => { e.setArch('all4-lower'); e.setView('arch') }, steps: ARCH_STEPS['all4-lower'], text: 'All-on-4' },
  { id: 'jaw', chip: 'Челюсть и нерв', hold: 8, labels: atlasLabels('jaw', 'healthy', null, 'vertical', 'ru', true).filter((l) => l.part !== 'jawbone'),
    show: (e) => { e.setView('jaw'); e.setRoots(true); e.setClosed(false) },
    text: 'Челюсть как на снимке КТ: корни зубов в кости, канал с нервом и пазухи — понятно, как близко к ним работает врач.' },
  { id: 'wisdom', chip: 'Зуб мудрости', hold: 7, labels: atlasLabels('wisdom', 'healthy', null, NERVE_WISDOM.id, 'ru', true),
    show: (e) => { e.setWisdom(NERVE_WISDOM.id); e.setView('wisdom') },
    // Первая фраза из атласа: на витрине подпись короткая
    text: `Зуб мудрости: ${NERVE_WISDOM.ru.name.toLowerCase()}. ${NERVE_WISDOM.ru.text.split('. ')[0]}.` },
  { id: 'implant', chip: 'Имплант', hold: 11, show: tooth('implant'), labels: toothLabels('implant', ['crown', 'abutment', 'implant', 'gum', 'bone']), steps: MODE_STEPS.implant, text: 'Имплант' },
  { id: 'endo', chip: 'Каналы', hold: 11, show: tooth('endo'), labels: toothLabels('endo', ['file', 'gutta', 'canal', 'bone']), steps: MODE_STEPS.endo, text: 'Лечение каналов' },
  { id: 'caries', chip: 'Кариес', hold: 7, labels: toothLabels('caries', ['caries', 'enamel', 'dentin', 'pulp']),
    show: (e) => { e.setView('tooth'); e.setMode('caries'); e.setCariesStage(2) },
    text: `Кариес дошёл до дентина. ${CARIES_STAGES[2]!.ru.text}` },
  { id: 'cut', chip: 'Зуб в разрезе', hold: 7, show: tooth('healthy'), labels: toothLabels('healthy', ['enamel', 'dentin', 'pulp', 'canal', 'gum', 'bone']),
    text: 'Эмаль, дентин, пульпа с нервом и корни в кости — пациент видит, что у него внутри зуба.' },
]

/** Название метки: часть зуба («Пульпа»), иначе подпись или номер метки. */
const labelName = (l: ShownLabel) => (l.part ? PARTS[l.part].ru.name : typeof l.n === 'string' ? l.n : l.title ?? String(l.n))

type Status = 'idle' | 'loading' | 'ready' | 'failed'

const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true

/**
 * Живой 3D-атлас на /about вместо картинки (владелец, 2026-12-16: «зуб в разрезе и другие тоже нужно показать»; фон —
 * светлый). Тот же движок, что в CRM; three.js и модели грузятся, только когда посетитель долистал до блока. Первой идёт
 * вся челюсть (брекеты), дальше — к одному зубу. Модель сама медленно вращается и сама переключает сцены (на кнопке бежит
 * полоска до следующей, смена — плавным проявлением), пока посетитель не нажал сцену или не взял модель мышью; тогда
 * автопоказ на паузе, «▶» включает его снова. «Уменьшить движение» в системе — без вращения и автопоказа. Подписи частей
 * едут за моделью. Блок ушёл с экрана — отрисовка на паузе. Нет WebGL — fallback.
 *
 * @param only какие сцены показать (id по порядку витрины); по умолчанию — все
 */
export default function Atlas3dShowcase({ fallback, only }: { fallback: ReactNode; only?: readonly string[] }) {
  const onlyKey = only?.join(',')
  // Список — один на всё время (useMemo по id): иначе таймер автопоказа сбрасывался бы с каждой перерисовкой
  const scenes = useMemo(() => (onlyKey ? SCENES.filter((s) => onlyKey.split(',').includes(s.id)) : SCENES), [onlyKey])
  const box = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const tags = useRef<(HTMLSpanElement | null)[]>([])
  const [engine, setEngine] = useState<AtlasEngine | null>(null)
  const [status, setStatus] = useState<Status>(() => (hasWebGL() && typeof IntersectionObserver !== 'undefined' ? 'idle' : 'failed'))
  const [current, setCurrent] = useState(0)
  const [step, setStep] = useState(0)
  const [auto, setAuto] = useState(() => !reducedMotion())
  const [onScreen, setOnScreen] = useState(false)
  const visible = useRef(false)

  // Движок — когда блок почти на экране; на паузе — когда ушёл
  useEffect(() => {
    if (status === 'failed' || !box.current) return
    let made: AtlasEngine | null = null
    let cancelled = false
    // Метки двигаем напрямую (каждый кадр), без перерисовки React
    const place = (points: ScreenPoint[]) => {
      points.forEach((p, i) => {
        const el = tags.current[i]
        if (!el) return
        el.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px)`
        el.classList.toggle('off', !p.visible)
        // У правого края плашка разворачивается влево — не вылезает за сцену (телефон)
        const w = canvas.current?.clientWidth ?? 0
        el.classList.toggle('edge', p.x > w * 0.62 || p.x + 16 + ((el.firstElementChild as HTMLElement | null)?.offsetWidth ?? 0) > w)
      })
    }
    const io = new IntersectionObserver(([entry]) => {
      visible.current = entry!.isIntersecting
      setOnScreen(entry!.isIntersecting)
      if (made) { made.setRunning(entry!.isIntersecting); return }
      if (!entry!.isIntersecting || !canvas.current) return
      setStatus('loading')
      import('../atlas/engine/engine').then(({ createAtlasEngine }) => {
        if (cancelled || !canvas.current) return
        made = createAtlasEngine(canvas.current, {
          onFrame: (points, s) => { place(points); setStep(s) },
          onLoading: (loading) => setStatus((st) => (st === 'failed' ? st : loading ? 'loading' : 'ready')),
          onPickTooth: () => undefined,
          onPickPart: () => undefined,
          onError: () => setStatus('failed'),
        }, { showcase: true, transparent: true })
        made.setAnatomy(true)
        made.setRoots(true)
        setEngine(made)
        setStatus('ready')
      }).catch(() => { if (!cancelled) setStatus('failed') })
    }, { rootMargin: '300px 0px' })
    io.observe(box.current)
    return () => { cancelled = true; io.disconnect(); made?.dispose() }
    // Создаём один раз; status 'failed' известен до первой отрисовки
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Сцена → движок (и метки этой сцены); новая сцена мягко проявляется
  useEffect(() => {
    if (!engine) return
    const s = scenes[current]!
    engine.setAnchors(s.labels.map((l) => l.at))
    s.show(engine)
    if (!reducedMotion()) {
      canvas.current?.animate?.([{ opacity: 0.15, transform: 'scale(.965)' }, { opacity: 1, transform: 'none' }],
        { duration: 900, easing: 'cubic-bezier(.2, .8, .2, 1)' })
    }
  }, [engine, current, scenes])

  // Автопоказ включили — модель снова медленно вращается; выключили — стоит
  useEffect(() => { engine?.setAutoRotate?.(auto) }, [engine, auto])

  // Автопоказ: следующая сцена через hold секунд; секунды идут, только пока блок на экране
  useEffect(() => {
    if (!engine || !auto) return
    let shown = 0
    const id = window.setInterval(() => {
      if (!visible.current) return
      shown += 1
      if (shown < scenes[current]!.hold) return
      setStep(0)
      setCurrent((current + 1) % scenes.length)
    }, 1000)
    return () => window.clearInterval(id)
  }, [engine, auto, current, scenes])

  if (status === 'failed') return <>{fallback}</>

  const pick = (i: number) => {
    setAuto(false)
    setStep(0)
    setCurrent(i)
  }
  const scene = scenes[current]!
  const caption = scene.steps ? scene.steps[Math.min(step, scene.steps.length - 1)]!.ru : scene.text
  return (
    <div ref={box} className={`vis vis-3d${onScreen ? '' : ' paused'}`}>
      <div className="vis-3d-stage" onPointerDown={() => setAuto(false)}>
        <div className="vis-3d-view">
        <canvas ref={canvas} className="vis-3d-canvas" aria-label={`3D-модель: ${scene.chip}`} role="img" />
        <div className="vis-3d-tags" aria-hidden="true">
          {status === 'ready' && scene.labels.map((l, i) => (
            <span key={`${scene.id}-${l.key}`} ref={(el) => { tags.current[i] = el }} className={`vis-3d-tag off${scene.id !== 'jaw' && scene.id !== 'wisdom' && scene.id !== 'arch' && l.at[0] < 0.2 ? ' left' : ''}`}
              style={{ '--i': i } as CSSProperties}><span>{labelName(l)}</span></span>
          ))}
        </div>
        {status !== 'ready' && <span className="vis-3d-loading"><span className="vis-3d-spin" />Загружаем 3D…</span>}
        </div>
        <p key={`${scene.id}-${step}`} className="vis-3d-caption" aria-live="polite">
          {scene.steps && <strong>{scene.text}. </strong>}{caption}
        </p>
      </div>
      <div className="vis-3d-chips" role="group" aria-label="Что показать">
        {scenes.length > 1 && (
          <button type="button" className="vis-3d-play" aria-pressed={auto} onClick={() => setAuto((a) => !a)}
            aria-label="Автопоказ" title={auto ? 'Пауза автопоказа' : 'Включить автопоказ'}>
            <span aria-hidden="true">{auto ? '❚❚' : '▶'}</span>
          </button>
        )}
        {scenes.map((s, i) => (
          <button key={s.id} type="button" className={i === current ? `on${auto ? ' timed' : ''}` : undefined} aria-pressed={i === current}
            style={{ '--hold': `${s.hold}s` } as CSSProperties} onClick={() => pick(i)}>
            {s.chip}
          </button>
        ))}
      </div>
      <p className="vis-3d-credit"><span className="vis-3d-drag">Вращайте мышью · </span><span className="vis-3d-drag-touch">Крутите пальцем · </span>Анатомия: BodyParts3D © DBCLS,{' '}
        <a href="https://creativecommons.org/licenses/by-sa/2.1/jp/deed.en" target="_blank" rel="noopener noreferrer">CC BY-SA 2.1 JP</a></p>
    </div>
  )
}
