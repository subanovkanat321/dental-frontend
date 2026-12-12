import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'

import {
  BITES, CARIES_STAGES, isMode, MODE_STEPS, MODES, numberedLabels, PARTS, UI, WISDOM,
  type AtlasMode, type AtlasView, type Lang, type PartId, type WisdomPosition,
} from './content'
import type { AtlasEngine, ScreenPoint } from './engine/engine'
import type { BiteType } from './geometry/bite'
import { isFdi } from './fdi'
import type { ArchId } from './geometry/archModel'
import type { OrthoId } from './geometry/orthoModel'
import { ARCH_CHIPS, ARCH_INFO, ARCH_STEPS, BRACES_STEPS, ORTHO_CHIPS, ORTHO_INFO } from './procedures'
import { atlasLabels, infoText } from './labels'
import { Schematic } from './Schematic'
import { hasWebGL } from './webgl'
import { telegram } from '../lib/telegram'
import { Loading } from '../layout/Loading'
import { reloadForStaleChunk } from '../lib/staleChunk'
import './atlas.css'

export interface AtlasProps {
  initialView?: AtlasView
  initialMode?: AtlasMode
  /** Номер зуба FDI: открыть челюсть с выделенным зубом. */
  initialTooth?: number
  lang?: Lang
  /** Есть — показываем «Закрыть» (полноэкранный показ); нет — атлас встроен в другой экран. */
  onClose?: () => void
  /** Кнопка «На весь экран» (Fullscreen API; в Telegram его нет — там атлас и так во всё окно). */
  fullscreen?: boolean
}

type Status = 'loading' | 'ready' | 'nogl' | 'error'

/** Верхний ряд FDI (справа у пациента — слева на экране) и нижний — как в зубной формуле. */
const UPPER_ROW = [18, 17, 16, 15, 14, 13, 12, 11, 21, 22, 23, 24, 25, 26, 27, 28]
const LOWER_ROW = [48, 47, 46, 45, 44, 43, 42, 41, 31, 32, 33, 34, 35, 36, 37, 38]

/**
 * 3D-атлас для показа пациенту: зуб в разрезе с номерами частей и роликами лечения, челюсть с выделением
 * зуба, положения зуба мудрости. three.js грузится отдельным чанком только здесь (import() в эффекте) —
 * основной бандл CRM не растёт. Без WebGL — плоская схема.
 */
/** Подписи челюстей над формулой (ru/ky). */
const JAWS: Record<'ru' | 'ky', [string, string]> = { ru: ['Верхняя челюсть', 'Нижняя челюсть'], ky: ['Үстүңкү жаак', 'Астыңкы жаак'] }

export function Atlas({ initialView, initialMode, initialTooth, lang: initialLang = 'ru', onClose, fullscreen = false }: AtlasProps) {
  const startTooth = initialTooth != null && isFdi(initialTooth) ? initialTooth : null
  const [view, setView] = useState<AtlasView>(startTooth != null ? 'jaw' : initialView ?? 'tooth')
  const [mode, setMode] = useState<AtlasMode>(isMode(initialMode) ? initialMode : 'healthy')
  const [stage, setStage] = useState(1)
  const [part, setPart] = useState<PartId | null>(null)
  const [fdi, setFdi] = useState<number | null>(startTooth)
  const [wisdom, setWisdom] = useState<WisdomPosition>('vertical')
  const [roots, setRoots] = useState(false)
  const [bite, setBite] = useState<BiteType>('normal')
  // Челюсти разведены (как всегда было), «Сомкнуть» или выбор прикуса — смыкаются
  const [closed, setClosed] = useState(false)
  const [lang, setLang] = useState<Lang>(initialLang)
  const [status, setStatus] = useState<Status>(() => (hasWebGL() ? 'loading' : 'nogl'))
  const [error, setError] = useState('')
  const [step, setStep] = useState(0)
  const [archId, setArchId] = useState<ArchId>('all4-lower')
  const [orthoId, setOrthoId] = useState<OrthoId>('braces')
  const [xray, setXray] = useState(true)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [engine, setEngine] = useState<AtlasEngine | null>(null)
  const labelRefs = useRef<(HTMLButtonElement | null)[]>([])
  const stepRef = useRef(0)
  const rootRef = useRef<HTMLDivElement>(null)
  const [full, setFull] = useState(false)
  const narrow = useNarrow()
  const [fdiOpen, setFdiOpen] = useState(false)
  useEffect(() => {
    const onFull = () => setFull(document.fullscreenElement != null)
    document.addEventListener('fullscreenchange', onFull)
    return () => document.removeEventListener('fullscreenchange', onFull)
  }, [])
  const canFull = fullscreen && !telegram() && Boolean(document.fullscreenEnabled)
  const toggleFull = () => {
    if (document.fullscreenElement) void document.exitFullscreen()
    else void rootRef.current?.requestFullscreen?.()?.catch(() => undefined)
  }
  const t = UI[lang]

  const labels = useMemo(() => atlasLabels(view, mode, fdi, wisdom, lang, roots, archId), [view, mode, fdi, wisdom, lang, roots, archId])

  // Движок: создаём один раз (three.js — динамическим import), убираем при закрытии (dispose)
  useEffect(() => {
    if (status === 'nogl' || !canvasRef.current) return
    let cancelled = false
    let engine: AtlasEngine | null = null
    const canvas = canvasRef.current
    import('./engine/engine')
      .then(({ createAtlasEngine }) => {
        if (cancelled) return
        engine = createAtlasEngine(canvas, {
          onFrame: (points, s) => {
            placeLabels(labelRefs.current, points)
            if (s !== stepRef.current) {
              stepRef.current = s
              setStep(s)
            }
          },
          onLoading: (loading) => setStatus((st) => (st === 'error' ? st : loading ? 'loading' : 'ready')),
          onPickTooth: (code) => { setFdi(code); setPart(null) },
          onPickPart: (p) => setPart((cur) => (cur === p ? null : p)),
          onError: (message) => {
            setError(message)
            setStatus('error')
          },
        })
        setEngine(engine)
        setStatus('ready')
      })
      .catch((e: unknown) => {
        if (cancelled) return
        // Вышла новая версия, а вкладка старая: кусок three.js старой сборки пропал — один раз
        // перезагрузиться, как ErrorBoundary (lib/staleChunk); не вышло — ошибка на экране
        if (reloadForStaleChunk(e)) return
        setError(e instanceof Error ? e.message : String(e))
        setStatus('error')
      })
    return () => {
      cancelled = true
      engine?.dispose()
    }
    // Движок создаётся один раз; status 'nogl' известен до первой отрисовки
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Состояние экрана → движок (движок появляется асинхронно — он в зависимостях)
  useEffect(() => { engine?.setView(view) }, [engine, view])
  useEffect(() => { engine?.setMode(mode) }, [engine, mode])
  useEffect(() => { engine?.setCariesStage(stage) }, [engine, stage])
  useEffect(() => { engine?.setPart(part) }, [engine, part])
  useEffect(() => { engine?.setTooth(fdi) }, [engine, fdi])
  useEffect(() => { engine?.setWisdom(wisdom) }, [engine, wisdom])
  useEffect(() => { engine?.setRoots(roots) }, [engine, roots])
  useEffect(() => { engine?.setBite(bite) }, [engine, bite])
  useEffect(() => { engine?.setClosed(closed) }, [engine, closed])
  useEffect(() => { engine?.setArch(archId) }, [engine, archId])
  useEffect(() => { engine?.setOrtho(orthoId) }, [engine, orthoId])
  useEffect(() => { engine?.setXray(xray) }, [engine, xray])
  useEffect(() => { engine?.setAnchors(labels.map((l) => l.at)) }, [engine, labels])

  const restartSteps = () => {
    stepRef.current = 0
    setStep(0)
  }
  const chooseView = (v: AtlasView) => {
    setView(v)
    setPart(null)
    // Ролик вида «Импланты» и «Брекеты» при открытии идёт с начала
    if (v === 'arch' || v === 'braces') restartSteps()
  }
  const chooseArch = (id: ArchId) => { setArchId(id); setPart(null); restartSteps() }
  const chooseOrtho = (id: OrthoId) => { setOrthoId(id); restartSteps() }
  /** «Назад/Дальше»: шаг сразу в подписи, движок играет его переход и ждёт. */
  const goStep = (i: number) => {
    stepRef.current = i
    setStep(i)
    engine?.stepTo(i)
  }
  const chooseMode = (m: AtlasMode) => {
    setMode(m)
    setPart(null)
    stepRef.current = 0
    setStep(0)
  }
  const steps = view === 'tooth' ? MODE_STEPS[mode] : view === 'arch' ? ARCH_STEPS[archId] : view === 'braces' ? BRACES_STEPS[orthoId] : undefined
  const info = view === 'arch' && !part ? ARCH_INFO[archId][lang] : view === 'braces' ? ORTHO_INFO[orthoId][lang] : infoText(view, mode, stage, part, fdi, wisdom, lang)
  const shownStep = steps ? Math.min(step, steps.length - 1) : 0
  const biteInfo = BITES.find((b) => b.id === bite)!
  // Телефон, челюсть без выбранного зуба: в карточке под моделью — прикус (3 строки и «ещё»), а не подсказка
  const biteCard = narrow && view === 'jaw' && fdi == null && part == null && status !== 'nogl'
  const phoneInfo = biteCard ? { name: `${t.bite}: ${biteInfo[lang].name.toLowerCase()}`, text: biteInfo[lang].text } : info
  /** «Корни и нерв»: вместе с корнями — кость, канал с нервом и пазухи; скрыли — подпись кости/нерва убрать. */
  const toggleRoots = (show: boolean) => {
    setRoots(show)
    setPart(null)
  }
  const chooseTooth = (code: number) => {
    setFdi(fdi === code ? null : code)
    setPart(null)
  }
  const chooseBite = (b: BiteType) => {
    setBite(b)
    // Прикус видно только при сомкнутых зубах
    setClosed(true)
  }

  return (
    <div ref={rootRef} className="atlas" data-view={view}>
      <header className="atlas-top">
        <strong className="atlas-title">{t.title}</strong>
        <div className="atlas-tabs" role="tablist" aria-label={t.title}>
          {(['tooth', 'jaw', 'wisdom', 'arch', 'braces'] as const).map((v) => (
            <button key={v} type="button" role="tab" aria-label={t[v]} aria-selected={view === v} className={view === v ? 'active' : ''} onClick={() => chooseView(v)}>
              <span className="atlas-long">{t[v]}</span>
              <span className="atlas-short" aria-hidden="true">{SHORT_TAB[v](t)}</span>
            </button>
          ))}
        </div>
        <div className="atlas-tools">
          <button type="button" aria-label={t.lang} onClick={() => setLang(lang === 'ru' ? 'ky' : 'ru')}>
            <span className="atlas-long">{t.lang}</span><span className="atlas-short" aria-hidden="true">{t.langShort}</span>
          </button>
          {status !== 'nogl' && <button type="button" className="atlas-reset" aria-label={t.resetView} onClick={() => engine?.resetView()}>⟲ <span>{t.resetView}</span></button>}
          {canFull && <button type="button" aria-pressed={full} onClick={toggleFull}>{full ? t.exitFullscreen : t.fullscreen}</button>}
          {onClose && <button type="button" className="atlas-close" onClick={onClose} aria-label={t.close}>✕ <span>{t.close}</span></button>}
        </div>
      </header>

      <div className="atlas-stage">
        {status === 'nogl' ? (
          <div className="atlas-fallback">
            <p className="atlas-note">{t.noWebgl}</p>
            <Schematic lang={lang} part={part} onPart={(p) => setPart(p === part ? null : p)} />
          </div>
        ) : (
          <>
            <canvas ref={canvasRef} className="atlas-canvas" aria-label={t.hint} />
            <div className="atlas-labels" aria-hidden={false}>
              {labels.map((l, i) => (
                <button key={l.key} type="button" ref={(el) => { labelRefs.current[i] = el }}
                  className={['atlas-dot', l.part && part === l.part ? 'active' : '', typeof l.n === 'string' ? 'wide' : ''].join(' ').trim()}
                  aria-label={l.part ? `${l.n}. ${PARTS[l.part][lang].name}` : l.title}
                  onClick={() => l.part && setPart(part === l.part ? null : l.part)}>
                  {l.n}
                </button>
              ))}
            </div>
            {/* Два этапа: сначала грузится движок (three.js — свой чанк), потом строится модель */}
            {status === 'loading' && <Loading variant="overlay" tone="dark" text={engine ? t.loading : t.loadingEngine} />}
            {status === 'error' && <div className="atlas-loading error" role="alert">{error}</div>}
          </>
        )}

        {view === 'tooth' && (
          <ol className="atlas-legend">
            {numberedLabels(mode).map((l) => (
              <li key={l.part}>
                <button type="button" className={part === l.part ? 'active' : ''} onClick={() => setPart(part === l.part ? null : l.part)}>
                  <span className="atlas-num">{l.n}</span> {PARTS[l.part][lang].name}
                </button>
              </li>
            ))}
          </ol>
        )}

        {/* Компьютер/планшет: описание поверх холста справа; телефон — под моделью (см. footer), не закрывая её */}
        {info && !narrow && <InfoCard info={info} more={t.more} less={t.less} clamp={false} />}
      </div>

      <footer className="atlas-bottom">
        {phoneInfo && narrow && <InfoCard info={phoneInfo} more={t.more} less={t.less} clamp />}
        {steps && status !== 'nogl' && (
          // Шаг ролика: «‹» и «›» по шагам, «↻» — с начала; на телефоне подпись между стрелками
          <div className="atlas-steps">
            <button type="button" className="atlas-step-nav" aria-label={t.prev} title={t.prev} disabled={shownStep === 0} onClick={() => goStep(shownStep - 1)}>‹</button>
            <span className="atlas-step" aria-live="polite">{steps[shownStep]![lang]}</span>
            <button type="button" className="atlas-step-nav" aria-label={t.next} title={t.next} disabled={shownStep >= steps.length - 1} onClick={() => goStep(shownStep + 1)}>›</button>
            <button type="button" className="atlas-replay" aria-label={t.replay} title={t.replay} onClick={() => { restartSteps(); engine?.replay() }}>
              <span aria-hidden="true">↻</span><span className="atlas-long" aria-hidden="true"> {t.replay}</span>
            </button>
          </div>
        )}
        {view === 'tooth' && (
          <>
            {mode === 'caries' && (
              <div className="atlas-stages atlas-chips" role="radiogroup" aria-label={t.stage}>
                <span className="atlas-stage-title">{t.stage}:</span>
                {CARIES_STAGES.map((s, i) => (
                  <button key={i} type="button" role="radio" aria-checked={stage === i} className={stage === i ? 'active' : ''} onClick={(e) => { setStage(i); reveal(e.currentTarget) }}>
                    <span className="atlas-num">{i + 1}</span> {s[lang].name}
                  </button>
                ))}
                <input type="range" min={0} max={3} step={1} value={stage} aria-label={t.stage} onChange={(e) => setStage(Number(e.target.value))} />
              </div>
            )}
            {/* Состояния — лентой чипов: на телефоне в одну строку с прокруткой, а не 2 ряда крупных кнопок */}
            <div className="atlas-modes atlas-chips atlas-fade" role="tablist" aria-label={t.tooth}>
              {MODES.map((m) => (
                <button key={m.id} type="button" role="tab" aria-selected={mode === m.id} className={mode === m.id ? 'active' : ''} onClick={(e) => { chooseMode(m.id); reveal(e.currentTarget) }}>{m[lang]}</button>
              ))}
            </div>
          </>
        )}
        {view === 'jaw' && status !== 'nogl' && (
          <div className="atlas-bite">
            <div className="atlas-bite-row">
              {/* Виды прикуса — лентой чипов, как состояния зуба; смыкание — отдельной кнопкой справа */}
              <div className="atlas-chips atlas-bites" role="radiogroup" aria-label={t.bite}>
                <span className="atlas-stage-title">{t.bite}:</span>
                {BITES.map((b) => (
                  <button key={b.id} type="button" role="radio" aria-checked={bite === b.id} className={bite === b.id ? 'active' : ''}
                    onClick={(e) => { chooseBite(b.id); reveal(e.currentTarget) }}>{b[lang].name}</button>
                ))}
              </div>
              <button type="button" className="atlas-jaws" onClick={() => setClosed(!closed)}>
                {closed ? t.openJaws : t.closeJaws}
              </button>
            </div>
            {!narrow && <p className="atlas-bite-note" aria-live="polite"><strong>{biteInfo[lang].name}.</strong> {biteInfo[lang].text}</p>}
          </div>
        )}
        {view === 'jaw' && (
          <div className="atlas-fdi">
            {/* Телефон: зуб выбирают нажатием на модель, сетка номеров — по кнопке (модель главная) */}
            {narrow && (
              <div className="atlas-fdi-bar">
                <button type="button" className="atlas-fdi-toggle" aria-expanded={fdiOpen} onClick={() => setFdiOpen(!fdiOpen)}>
                  {t.pickTooth} <span aria-hidden="true">{fdiOpen ? '⌄' : '›'}</span>
                </button>
                <label className="atlas-check"><input type="checkbox" checked={roots} onChange={(e) => toggleRoots(e.target.checked)} /> {t.rootsShort}</label>
              </div>
            )}
            {/* Зубная формула как у стоматологов: верх 18…11 | 21…28, низ 48…41 | 31…38 (правая сторона пациента —
                слева). Половины челюсти — группами по 8: на телефоне каждая своей строкой, а не «7 + 6 + 3» */}
            {(!narrow || fdiOpen) && [UPPER_ROW, LOWER_ROW].map((row, r) => (
              <div key={r} className="atlas-fdi-row" role="group" aria-label={JAWS[lang][r]}>
                <span className="atlas-fdi-jaw" aria-hidden="true">{JAWS[lang][r]}</span>
                {[row.slice(0, 8), row.slice(8)].map((half, h) => (
                  <div key={h} className={h === 1 ? 'atlas-fdi-half mid' : 'atlas-fdi-half'}>
                    {half.map((code) => (
                      <button key={code} type="button" className={fdi === code ? 'active' : undefined} aria-pressed={fdi === code}
                        onClick={() => chooseTooth(code)}>{code}</button>
                    ))}
                  </div>
                ))}
              </div>
            ))}
            {!narrow && <label className="atlas-check"><input type="checkbox" checked={roots} onChange={(e) => toggleRoots(e.target.checked)} /> {t.roots}</label>}
          </div>
        )}
        {view === 'arch' && (
          <div className="atlas-arch">
            <div className="atlas-chips atlas-fade" role="radiogroup" aria-label={t.arch}>
              {ARCH_CHIPS.map((c) => (
                <button key={c.id} type="button" role="radio" aria-checked={archId === c.id} className={archId === c.id ? 'active' : ''}
                  onClick={(e) => { chooseArch(c.id); reveal(e.currentTarget) }}>{c[lang]}</button>
              ))}
            </div>
            {status !== 'nogl' && <label className="atlas-check"><input type="checkbox" checked={xray} onChange={(e) => setXray(e.target.checked)} /> {t.xray}</label>}
          </div>
        )}
        {view === 'braces' && (
          <div className="atlas-modes atlas-chips" role="radiogroup" aria-label={t.braces}>
            {ORTHO_CHIPS.map((c) => (
              <button key={c.id} type="button" role="radio" aria-checked={orthoId === c.id} className={orthoId === c.id ? 'active' : ''}
                onClick={(e) => { chooseOrtho(c.id); reveal(e.currentTarget) }}>{c[lang]}</button>
            ))}
          </div>
        )}
        {view === 'wisdom' && (
          <div className="atlas-modes atlas-chips">
            {WISDOM.map((w) => (
              <button key={w.id} type="button" aria-pressed={wisdom === w.id} className={wisdom === w.id ? 'active' : ''} onClick={(e) => { setWisdom(w.id); reveal(e.currentTarget) }}>{w[lang].name}</button>
            ))}
          </div>
        )}
      </footer>
    </div>
  )
}

/** Короткие подписи вкладок на телефоне: пять вкладок в одну строку. */
const SHORT_TAB: Record<AtlasView, (t: (typeof UI)[Lang]) => string> = {
  tooth: (t) => t.toothShort, jaw: (t) => t.jaw, wisdom: (t) => t.wisdomShort, arch: (t) => t.archShort, braces: (t) => t.bracesShort,
}

/** Телефон (как в atlas.css, max-width: 700px): описание под моделью, лента чипов, сетка номеров по кнопке. */
const NARROW = '(max-width: 700px)'
function useNarrow(): boolean {
  const query = () => typeof window.matchMedia === 'function' && window.matchMedia(NARROW).matches
  const [narrow, setNarrow] = useState(query)
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return
    const mq = window.matchMedia(NARROW)
    const on = () => setNarrow(mq.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])
  return narrow
}

/** Выбранный чип ленты — в зону видимости (лента на телефоне прокручивается вбок). */
function reveal(el: HTMLElement): void {
  el.scrollIntoView?.({ block: 'nearest', inline: 'nearest', behavior: 'smooth' })
}

/**
 * Карточка описания. На телефоне (clamp) — 3 строки и «ещё»: длинный текст не отнимает место у модели.
 * «ещё» показываем, только если текст правда не влез (замер после отрисовки), раскрытие — по нажатию.
 */
function InfoCard({ info, more, less, clamp }: { info: { name: string; text: string }; more: string; less: string; clamp: boolean }) {
  // Раскрыт именно этот текст: другой (новое состояние, часть) — снова свёрнут. Карточку не пересоздаём —
  // aria-live должен остаться тем же элементом, иначе экранный диктор не прочтёт новый текст
  const [openText, setOpenText] = useState<string | null>(null)
  const open = openText === info.text
  const [overflow, setOverflow] = useState(false)
  const textRef = useRef<HTMLParagraphElement>(null)
  useLayoutEffect(() => {
    const el = textRef.current
    if (!clamp || open || !el) return
    const measure = () => setOverflow(el.scrollHeight > el.clientHeight + 1)
    measure()
    if (typeof ResizeObserver !== 'function') return
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [clamp, open, info.text])
  return (
    <aside className={clamp ? 'atlas-info compact' : 'atlas-info'} aria-live="polite">
      <h2>{info.name}</h2>
      <p ref={textRef} className={clamp && !open ? 'clamped' : undefined}>{info.text}</p>
      {clamp && (overflow || open) && (
        <button type="button" className="atlas-more" aria-expanded={open} onClick={() => setOpenText(open ? null : info.text)}>{open ? less : more}</button>
      )}
    </aside>
  )
}

/** Метки двигаем напрямую в DOM: 60 раз в секунду через React было бы расточительно. */
function placeLabels(els: (HTMLButtonElement | null)[], points: ScreenPoint[]): void {
  for (let i = 0; i < els.length; i++) {
    const el = els[i]
    const p = points[i]
    if (!el) continue
    if (!p) {
      el.style.visibility = 'hidden'
      continue
    }
    el.style.visibility = p.visible ? 'visible' : 'hidden'
    el.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px) translate(-50%, -50%)`
  }
}
