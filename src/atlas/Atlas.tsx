import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'

import {
  BITES, CARIES_STAGES, isMode, MODE_STEPS, MODES, numberedLabels, PARTS, UI, WISDOM,
  type AtlasMode, type AtlasView, type Lang, type PartId, type WisdomPosition,
} from './content'
import type { AtlasEngine, ScreenPoint } from './engine/engine'
import type { BiteType } from './geometry/bite'
import { isFdi } from './fdi'
import type { ArchId } from './geometry/archModel'
import type { OrthoView } from './geometry/orthoModel'
import { ARCH_CHIPS, ARCH_INFO, ARCH_STEPS, BRACES_STEPS, MOVE_CALLOUTS, MOVE_KEY, ORTHO_CHIPS, ORTHO_INFO } from './procedures'
import { keyAt } from './geometry/movementModel'
import { atlasLabels, infoText, spreadLabels, type LabelBox, type ShownLabel } from './labels'
import { AtlasMenu } from './AtlasMenu'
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
  // По умолчанию выключено: подписи «кость», «пазуха», «нерв» закрывали зубы (владелец 2026-12-19)
  const [roots, setRoots] = useState(false)
  // Модель: настоящая анатомия (по умолчанию) или прежняя схема; выбор помнит браузер (не персональные данные)
  const [anatomy, setAnatomy] = useState(readAnatomy)
  const [bite, setBite] = useState<BiteType>('normal')
  // Челюсти разведены (как всегда было), «Сомкнуть» или выбор прикуса — смыкаются
  const [closed, setClosed] = useState(false)
  const [lang, setLang] = useState<Lang>(initialLang)
  const [status, setStatus] = useState<Status>(() => (hasWebGL() ? 'loading' : 'nogl'))
  const [error, setError] = useState('')
  const [step, setStep] = useState(0)
  const [archId, setArchId] = useState<ArchId>('all4-lower')
  const [orthoId, setOrthoId] = useState<OrthoView>('braces')
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [engine, setEngine] = useState<AtlasEngine | null>(null)
  const labelRefs = useRef<(HTMLElement | null)[]>([])
  /** Выноски: линия от отодвинутой метки к её точке на модели (и точка), по одной на метку. */
  const leaderRefs = useRef<(SVGGElement | null)[]>([])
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

  const labels = useMemo((): ShownLabel[] => (view === 'braces' && orthoId === 'movement'
    // «Как двигается зуб»: выноски-подписи; точки ставит сама сцена (зуб и кость движутся), здесь — центр зуба для подгонки кадра
    ? MOVE_CALLOUTS[lang].map((n, i) => ({ key: `move-${i}`, n, at: [0, 0, 0] as const }))
    : atlasLabels(view, mode, fdi, wisdom, lang, roots, archId, anatomy, stage)), [view, orthoId, mode, fdi, wisdom, lang, roots, archId, anatomy, stage])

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
            placeLabels(labelRefs.current, leaderRefs.current, points)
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
  useEffect(() => { engine?.setAnatomy(anatomy) }, [engine, anatomy])
  useEffect(() => { engine?.setBite(bite) }, [engine, bite])
  useEffect(() => { engine?.setClosed(closed) }, [engine, closed])
  useEffect(() => { engine?.setArch(archId) }, [engine, archId])
  useEffect(() => { engine?.setOrtho(orthoId) }, [engine, orthoId])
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
  const chooseOrtho = (id: OrthoView) => { setOrthoId(id); restartSteps() }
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
  // «Модель» (анатомия/схема) — где она что-то меняет: у разреза зуба и у «Как двигается зуб» модель одна
  const modelMenu = view !== 'tooth' && status !== 'nogl' && !(view === 'braces' && orthoId === 'movement')
  // Телефон, челюсть без выбранного зуба: в карточке под моделью — прикус (3 строки и «ещё»), а не подсказка
  const biteCard = narrow && view === 'jaw' && fdi == null && part == null && status !== 'nogl'
  const phoneInfo = biteCard ? { name: `${t.bite}: ${biteInfo[lang].name.toLowerCase()}`, text: biteInfo[lang].text } : info
  /** «Корни и нерв»: вместе с корнями — кость, канал с нервом и пазухи; скрыли — подпись кости/нерва убрать. */
  const chooseAnatomy = (on: boolean) => {
    setAnatomy(on)
    try { localStorage.setItem(ANATOMY_KEY, on ? '1' : '0') } catch { /* приватный режим — просто не запомним */ }
  }
  const toggleRoots = (show: boolean) => {
    setRoots(show)
    setPart(null)
  }
  const chooseTooth = (code: number) => {
    setFdi(fdi === code ? null : code)
    setPart(null)
  }
  /** «Посмотреть прикус ›» из «Брекетов»: «Челюсть» с сомкнутыми зубами, прикус — выбранный (сначала правильный). */
  const seeBite = () => {
    chooseView('jaw')
    setFdi(null)
    setFdiOpen(false)
    setClosed(true)
  }
  const chooseBite = (b: BiteType) => {
    setBite(b)
    // Прикус видно только при сомкнутых зубах
    setClosed(true)
  }

  return (
    <div ref={rootRef} className="atlas" data-view={view}>
      {/* Шапка одной строкой (2026-12-13): название, тема — выпадающим списком, справа значки (подпись — во всплывающей подсказке) */}
      <header className="atlas-top">
        <strong className="atlas-title">{t.title}</strong>
        <AtlasMenu className="atlas-topic" label={t.topic} value={view} onChange={chooseView}
          options={VIEWS.map((v) => ({ id: v, text: t[v], short: SHORT_TOPIC[v](t) }))} />
        {/* Модель: настоящая анатомия или прежняя схема — в шапке, чтобы не занимать второй ряд кнопок под моделью */}
        {!narrow && modelMenu && (
          <AtlasMenu className="atlas-model" label={t.model} value={anatomy ? 'anatomy' : 'schema'} onChange={(id) => chooseAnatomy(id === 'anatomy')}
            options={[{ id: 'anatomy', text: t.anatomy }, { id: 'schema', text: t.schema }]} />
        )}
        <div className="atlas-tools">
          <button type="button" className="atlas-icon atlas-lang" aria-label={t.lang} title={t.lang} onClick={() => setLang(lang === 'ru' ? 'ky' : 'ru')}>{t.langShort}</button>
          {status !== 'nogl' && <button type="button" className="atlas-icon" aria-label={t.resetView} title={t.resetView} onClick={() => engine?.resetView()}><span aria-hidden="true">⟲</span></button>}
          {/* Телефон: и так во весь экран — значка нет, место «Теме» */}
          {canFull && !narrow && (
            <button type="button" className="atlas-icon" aria-label={full ? t.exitFullscreen : t.fullscreen} title={full ? t.exitFullscreen : t.fullscreen} aria-pressed={full} onClick={toggleFull}>
              <span aria-hidden="true">{full ? '⤡' : '⤢'}</span>
            </button>
          )}
          {onClose && <button type="button" className="atlas-icon atlas-close" onClick={onClose} aria-label={t.close} title={t.close}><span aria-hidden="true">✕</span></button>}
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
              <svg className="atlas-leaders" aria-hidden="true">
                {labels.map((l, i) => (
                  <g key={l.key} ref={(el) => { leaderRefs.current[i] = el }} visibility="hidden">
                    <line />
                    <circle r="3.5" />
                  </g>
                ))}
              </svg>
              {/* Метка части — кнопка (открывает описание); номер зуба и выноски ролика — просто подпись, не кнопка */}
              {labels.map((l, i) => {
                const ref = (el: HTMLElement | null) => { labelRefs.current[i] = el }
                const cls = ['atlas-dot', l.part && part === l.part ? 'active' : '', typeof l.n === 'string' ? 'wide' : '', l.part ? '' : 'plain'].join(' ').trim()
                const p = l.part
                return p ? (
                  <button key={l.key} type="button" ref={ref} className={cls} aria-label={`${l.n}. ${PARTS[p][lang].name}`}
                    onClick={() => setPart(part === p ? null : p)}>
                    {l.n}
                  </button>
                ) : (
                  <span key={l.key} ref={ref} className={cls} title={l.title}>{l.n}</span>
                )
              })}
            </div>
            {/* Два этапа: сначала грузится движок (three.js — свой чанк), потом строится модель */}
            {status === 'loading' && <Loading variant="overlay" tone="dark" text={engine ? t.loading : t.loadingEngine} />}
            {/* Понятный текст пациенту; техническая причина — мелко, чтобы владелец мог прислать скриншот */}
            {status === 'error' && <div className="atlas-loading error" role="alert">{t.loadFailed}<small className="atlas-error-detail">{error}</small></div>}
            {/* Анатомия — кости и зубы из BodyParts3D: лицензия CC BY-SA требует подписи */}
            {view !== 'tooth' && (anatomy || (view === 'braces' && orthoId === 'movement')) && (
              <p className="atlas-credit">
                {t.credit},{' '}
                <a href="https://creativecommons.org/licenses/by-sa/2.1/jp/deed.en" target="_blank" rel="noopener noreferrer">CC BY-SA 2.1 JP</a>
              </p>
            )}
          </>
        )}

        {/* Легенда — части зуба (номера как на метках), не стадии: стадия кариеса выбирается одна — внизу (2026-12-18,
            владелец: «в двух местах стадия выбирается»). Нажатие подсвечивает часть на модели и открывает её описание */}
        {view === 'tooth' && (
          <nav className="atlas-legend" aria-label={t.parts}>
            <p className="atlas-legend-title" aria-hidden="true">{t.parts}</p>
            <ol>
              {numberedLabels(mode, stage).map((l) => (
                <li key={l.part}>
                  <button type="button" className={part === l.part ? 'active' : ''} aria-pressed={part === l.part} onClick={() => setPart(part === l.part ? null : l.part)}>
                    <span className="atlas-num">{l.n}</span> {PARTS[l.part][lang].name}
                    {mode === 'caries' && l.part === CARIES_LAYER[stage] && <span className="atlas-reach">{t.cariesHere}</span>}
                  </button>
                </li>
              ))}
            </ol>
          </nav>
        )}

        {/* Компьютер/планшет: описание поверх холста справа; телефон — под моделью (см. footer), не закрывая её */}
        {info && !narrow && <InfoCard info={info} more={t.more} less={t.less} clamp={false} />}
      </div>

      {/* Низ: шаг ролика (ширина постоянная — кнопки не прыгают от длины подписи), под ним — один ряд: что показать
          выпадающим списком и 1–2 переключателя. Списки вместо рядов чипов (2026-12-13, владелец) */}
      <footer className="atlas-bottom">
        {phoneInfo && narrow && <InfoCard info={phoneInfo} more={t.more} less={t.less} clamp />}
        {view === 'jaw' && !narrow && status !== 'nogl' && (
          <p className="atlas-bite-note" aria-live="polite"><strong>{biteInfo[lang].name}.</strong> {biteInfo[lang].text}</p>
        )}
        {view === 'braces' && orthoId === 'movement' && status !== 'nogl' && (
          // Легенда цветов подсвечивает то, что происходит на этом шаге
          <ul className="atlas-key" aria-label={t.kind}>
            {MOVE_KEY[lang].map((text, i) => (
              <li key={text} className={keyAt(shownStep).includes(i) ? 'on' : undefined}><i className={`atlas-key-${i}`} aria-hidden="true" />{text}</li>
            ))}
          </ul>
        )}
        {steps && status !== 'nogl' && (
          <div className="atlas-steps">
            <button type="button" className="atlas-step-nav" aria-label={t.prev} title={t.prev} disabled={shownStep === 0} onClick={() => goStep(shownStep - 1)}>‹</button>
            <span className="atlas-step" aria-live="polite">{steps[shownStep]![lang]}</span>
            <button type="button" className="atlas-step-nav" aria-label={t.next} title={t.next} disabled={shownStep >= steps.length - 1} onClick={() => goStep(shownStep + 1)}>›</button>
            <button type="button" className="atlas-step-nav atlas-replay" aria-label={t.replay} title={t.replay} onClick={() => { restartSteps(); engine?.replay() }}>
              <span aria-hidden="true">↻</span>
            </button>
          </div>
        )}
        {view === 'jaw' && fdiOpen && (
          // Зубная формула как у стоматологов: верх 18…11 | 21…28, низ 48…41 | 31…38 (правая сторона пациента —
          // слева). Половины челюсти — группами по 8: на телефоне каждая своей строкой. Открывается «Зуб по номеру»
          <div className="atlas-fdi">
            {[UPPER_ROW, LOWER_ROW].map((row, r) => (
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
          </div>
        )}
        <div className="atlas-controls">
          {view === 'tooth' && (
            <>
              <AtlasMenu up label={t.state} value={mode} onChange={chooseMode} options={MODES.map((m) => ({ id: m.id, text: m[lang] }))} />
              {/* Стадия — одна строка шагов «Пятно › Эмаль › Дентин › Пульпа» без номеров: номера — у частей зуба.
                  Пройденные стадии подкрашены — видно, как кариес идёт вглубь */}
              {mode === 'caries' && (
                <div className="atlas-stages" role="radiogroup" aria-label={t.stage}>
                  <span className="atlas-stages-label" aria-hidden="true">{t.stage}</span>
                  <div className="atlas-stages-row">
                    {CARIES_STAGES.map((s, i) => (
                      <button key={i} type="button" role="radio" aria-checked={stage === i}
                        className={stage === i ? 'active' : i < stage ? 'passed' : undefined} onClick={() => { setStage(i); setPart(null) }}>
                        {s[lang].name}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
          {view === 'jaw' && (
            <>
              {status !== 'nogl' && (
                <>
                  <AtlasMenu up label={t.bite} value={bite} onChange={chooseBite} options={BITES.map((b) => ({ id: b.id, text: b[lang].name }))} />
                  <button type="button" className="atlas-pill" onClick={() => setClosed(!closed)}>{closed ? t.openJaws : t.closeJaws}</button>
                </>
              )}
              <button type="button" className="atlas-pill" aria-expanded={fdiOpen} onClick={() => setFdiOpen(!fdiOpen)}>
                {t.pickTooth} <span aria-hidden="true">{fdiOpen ? '⌄' : '›'}</span>
              </button>
              <label className="atlas-check"><input type="checkbox" checked={roots} onChange={(e) => toggleRoots(e.target.checked)} /> {narrow ? t.rootsShort : t.roots}</label>
            </>
          )}
          {view === 'wisdom' && (
            <AtlasMenu up label={t.position} value={wisdom} onChange={setWisdom} options={WISDOM.map((w) => ({ id: w.id, text: w[lang].name }))} />
          )}
          {view === 'arch' && (
            <AtlasMenu up label={t.scheme} value={archId} onChange={chooseArch} options={ARCH_CHIPS.map((c) => ({ id: c.id, text: c[lang] }))} />
          )}
          {view === 'braces' && (
            <>
              <AtlasMenu up label={t.kind} value={orthoId} onChange={chooseOrtho} options={ORTHO_CHIPS.map((c) => ({ id: c.id, text: c[lang] }))} />
              {/* Брекеты исправляют и прикус: на «Челюсти» — зубы сомкнуты, виды прикуса в списке «Прикус» */}
              {status !== 'nogl' && <button type="button" className="atlas-pill" onClick={seeBite}>{t.seeBite} <span aria-hidden="true">›</span></button>}
            </>
          )}
          {/* Телефон: шапка узкая (там тема) — «Модель» внизу, к остальным кнопкам */}
          {narrow && modelMenu && (
            <AtlasMenu up label={t.model} value={anatomy ? 'anatomy' : 'schema'} onChange={(id) => chooseAnatomy(id === 'anatomy')}
              options={[{ id: 'anatomy', text: t.anatomy }, { id: 'schema', text: t.schema }]} />
          )}
        </div>
      </footer>
    </div>
  )
}

/** До какого слоя дошёл кариес на стадии (0 — пятно … 3 — пульпа): этот слой отмечен в легенде. */
const CARIES_LAYER: readonly PartId[] = ['enamel', 'enamel', 'dentin', 'pulp']

/** Где браузер помнит выбор «Модель» (анатомия/схема). */
const ANATOMY_KEY = 'tish.atlas.anatomy'
function readAnatomy(): boolean {
  try { return localStorage.getItem(ANATOMY_KEY) !== '0' } catch { return true }
}

/** Темы атласа — пункты списка «Тема» в шапке. */
const VIEWS: readonly AtlasView[] = ['tooth', 'jaw', 'wisdom', 'arch', 'braces']
/** На кнопке «Тема» на телефоне — короче («Импланты»), в списке — полностью. */
const SHORT_TOPIC: Record<AtlasView, (t: (typeof UI)[Lang]) => string> = {
  tooth: (t) => t.tooth, jaw: (t) => t.jaw, wisdom: (t) => t.wisdom, arch: (t) => t.archShort, braces: (t) => t.bracesShort,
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

/**
 * Метки двигаем напрямую в DOM: 60 раз в секунду через React было бы расточительно. Близкие метки расходятся
 * (spreadLabels), отодвинутая соединяется со своей точкой модели выноской — линией с точкой на конце.
 */
function placeLabels(els: (HTMLElement | null)[], leaders: (SVGGElement | null)[], points: ScreenPoint[]): void {
  const boxes: LabelBox[] = els.map((el, i) => {
    const p = points[i]
    return { x: p?.x ?? 0, y: p?.y ?? 0, w: el?.offsetWidth || 34, h: el?.offsetHeight || 34, visible: Boolean(el && p?.visible) }
  })
  const box = els.find(Boolean)?.parentElement
  const placed = spreadLabels(boxes, box?.clientWidth ?? 0, box?.clientHeight ?? 0)
  for (let i = 0; i < els.length; i++) {
    const el = els[i]
    if (!el) continue
    const b = boxes[i]!, at = placed[i]!
    el.style.visibility = b.visible ? 'visible' : 'hidden'
    el.style.transform = `translate(${at.x.toFixed(1)}px, ${at.y.toFixed(1)}px) translate(-50%, -50%)`
    const g = leaders[i]
    if (!g) continue
    const show = b.visible && at.moved
    g.setAttribute('visibility', show ? 'visible' : 'hidden')
    if (!show) continue
    const line = g.firstElementChild as SVGLineElement, dot = g.lastElementChild as SVGCircleElement
    line.setAttribute('x1', at.x.toFixed(1)); line.setAttribute('y1', at.y.toFixed(1))
    line.setAttribute('x2', b.x.toFixed(1)); line.setAttribute('y2', b.y.toFixed(1))
    dot.setAttribute('cx', b.x.toFixed(1)); dot.setAttribute('cy', b.y.toFixed(1))
  }
}
