import { useEffect, useRef, useState, type ReactNode } from 'react'

import { haptic, hapticTap } from '../../lib/telegram'
import { LineIcon } from '../../layout/LineIcon'
import { useWakeLock } from '../../lib/wakeLock'
import { PaHead } from '../app/ui'
import { dayShort, type Lang, type T } from '../i18n'
import { loadDays, QUARTER_MS, quarterAt, recordBrush, streakOf, TOTAL_MS, weekOf, type BrushDays } from './brushing'
import { ShopsLink } from './ShopsLink'
import './care.css'

type Phase = 'ready' | 'running' | 'paused' | 'done'

/** «1:30» */
const clock = (ms: number) => {
  const s = Math.ceil(ms / 1000)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/**
 * «🪥 Чистка зубов» (2026-12-02): таймер на 2 минуты по четвертям рта — схема подсвечивает текущую четверть, подсказка
 * как чистить, лёгкий «тук» при смене четверти и «готово» в конце. Дочистил — +1 к дню, серия дней и неделя точками
 * (только в этом телефоне). Без сети работает целиком: ни одного запроса. {@code reminder} — опция напоминания ботом.
 */
export function BrushScreen({ t, lang, reminder }: { t: T; lang: Lang; reminder?: ReactNode }) {
  const [phase, setPhase] = useState<Phase>('ready')
  const [elapsed, setElapsed] = useState(0)
  const [days, setDays] = useState<BrushDays>(() => loadDays())
  // Время считаем от старта (Date.now), а не тиками: свёрнутый Telegram и медленный телефон не растягивают 2 минуты
  const started = useRef(0)
  const quarter = useRef(0)
  // Конец засчитываем один раз: следующий тик интервала успевает прийти до перерисовки
  const finished = useRef(false)
  useWakeLock(phase === 'running')

  useEffect(() => {
    if (phase !== 'running') return
    const id = setInterval(() => {
      const now = Math.min(TOTAL_MS, Date.now() - started.current)
      setElapsed(now)
      const q = quarterAt(now)
      if (now >= TOTAL_MS) {
        if (finished.current) return
        finished.current = true
        setPhase('done')
        haptic('success')
        // Не в функции-обновлении: StrictMode зовёт её дважды, а запись в хранилище — побочный эффект
        setDays(recordBrush(loadDays()))
      } else if (q !== quarter.current) {
        quarter.current = q
        hapticTap()
      }
    }, 200)
    return () => clearInterval(id)
  }, [phase])

  const start = () => {
    started.current = Date.now() - (phase === 'paused' ? elapsed : 0)
    if (phase !== 'paused') {
      setElapsed(0)
      quarter.current = 0
      finished.current = false
    }
    setPhase('running')
    hapticTap()
  }
  const restart = () => {
    setPhase('ready')
    setElapsed(0)
    quarter.current = 0
  }

  const q = quarterAt(elapsed)
  const inQuarter = phase === 'done' ? QUARTER_MS : elapsed - q * QUARTER_MS
  const streak = streakOf(days)
  const active = phase === 'running' || phase === 'paused'
  return (
    <section className="screen pa-page care-brush">
      <PaHead title={t('brushTitle')} sub={t('brushSub')} />
      <div className="pa-cols">
      <div className="pa-card brush-card">
        <Jaw quarter={phase === 'done' ? 4 : active ? q : -1} progress={inQuarter / QUARTER_MS} label={t('brushJaw')}
          center={<>
            <span className="brush-clock num" role="timer" aria-live="off">{clock(TOTAL_MS - elapsed)}</span>
            {active && <span className="hint">{t('brushQuarter', { n: q + 1 })}</span>}
          </>} />
        <div className="brush-say" aria-live="polite">
          {phase === 'ready' && <p>{t('brushReady')}</p>}
          {active && <><p className="brush-where">{t(`brushQ${q}`)}</p><p className="hint">{t(`brushHow${q}`)}</p></>}
          {phase === 'done' && <><p className="brush-where">{t('brushDone')}</p><p className="hint">{t('brushDoneHint')}</p></>}
        </div>
        <div className="brush-actions">
          {phase === 'ready' && <button type="button" className="btn primary" onClick={start}>{t('brushStart')}</button>}
          {phase === 'running' && <button type="button" className="btn primary" onClick={() => setPhase('paused')}>{t('brushPause')}</button>}
          {phase === 'paused' && <button type="button" className="btn primary" onClick={start}>{t('brushResume')}</button>}
          {phase === 'paused' && <button type="button" className="btn" onClick={restart}>{t('brushRestart')}</button>}
          {phase === 'done' && <button type="button" className="btn" onClick={restart}>{t('brushAgain')}</button>}
        </div>
      </div>

      <div className="pa-col">
      <div className="pa-card brush-week">
        <p className="brush-streak">{streak > 0 ? t('brushStreak', { n: streak }) : t('brushStreakNone')}</p>
        <ol className="brush-days" aria-label={t('brushWeek')}>
          {weekOf(days).map((d) => (
            <li key={d.date} data-count={Math.min(2, d.count)} aria-label={`${dayShort(lang, d.date)}: ${d.count}`}>
              <span className="brush-dot" aria-hidden="true">{d.count > 0 && <LineIcon name="check" size={16} />}</span>
              <span className="hint">{dayShort(lang, d.date).split(/[ ,]/)[0]}</span>
            </li>
          ))}
        </ol>
        <p className="hint small">{t('brushTwice')} {t('brushLocal')}</p>
      </div>
      {reminder}
      <ShopsLink t={t} lang={lang} />
      </div>
      </div>
    </section>
  )
}

/**
 * Схема рта сверху: верхняя и нижняя дуги, каждая из двух четвертей. Четверти — как видит сам пациент: его правая — справа.
 * Текущая — бирюзовая и заполняется за 30 секунд, пройденные — мягкой заливкой.
 */
function Jaw({ quarter, progress, label, center }: { quarter: number; progress: number; label: string; center: ReactNode }) {
  // Порядок четвертей: верх справа, верх слева, низ слева, низ справа — по кругу, как чистят
  // Окружность r=118 с зазорами между четвертями; верхние заполняются от середины к краю, нижние — тоже от середины
  const arcs = [
    { d: 'M 162.3 32.6 A 118 118 0 0 1 267.4 137.7' },
    { d: 'M 137.7 32.6 A 118 118 0 0 0 32.6 137.7' },
    { d: 'M 137.7 267.4 A 118 118 0 0 1 32.6 162.3' },
    { d: 'M 162.3 267.4 A 118 118 0 0 0 267.4 162.3' },
  ]
  // На схеме «справа у пациента» — справа: смотрим его глазами, не как врач
  return (
    <div className="brush-jaw">
      <svg viewBox="0 0 300 300" role="img" aria-label={label}>
        {arcs.map((a, i) => {
          const state = i < quarter ? 'done' : i === quarter ? 'now' : 'next'
          return (
            <g key={i} className={`brush-arc ${state}`}>
              <path d={a.d} pathLength={1} className="brush-arc-bg" />
              {state === 'now' && <path d={a.d} pathLength={1} className="brush-arc-fill" style={{ strokeDasharray: `${progress} 1` }} />}
            </g>
          )
        })}
      </svg>
      <div className="brush-center">{center}</div>
    </div>
  )
}
