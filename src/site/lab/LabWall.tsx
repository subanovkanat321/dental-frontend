import { useEffect, useState } from 'react'

import { timeOf, todayIn } from '../../lib/time'
import { useWakeLock } from '../../lib/wakeLock'
import { translator, type LinkLang } from '../linkPage'
import { dayTitle, shortDay, stageName } from './labAppTexts'
import { useLab } from './labContext'
import { making, whenOf, type Work } from './labData'
import { LabIcon } from './LabIcon'
import { shortClinic, shortNames } from './labName'
import { stageText } from './labStageTexts'

const TEXTS = {
  ru: { late: 'Просрочено', today: 'Сегодня', tomorrow: 'Завтра', none: 'Пусто', full: 'На весь экран', close: 'Закрыть табло', offline: 'Нет связи — показано последнее', page: '{a} из {b}' },
  ky: { late: 'Мөөнөтү өттү', today: 'Бүгүн', tomorrow: 'Эртең', none: 'Бош', full: 'Толук экранга', close: 'Таблону жабуу', offline: 'Байланыш жок — акыркысы көрсөтүлдү', page: '{b} ичинен {a}' },
} satisfies Record<LinkLang, Record<string, string>>

const COLUMNS = ['late', 'today', 'tomorrow'] as const
/** Высота карточки с отступом и всего, что над ними, — столько же в labApp.css (.lab-wall). */
const CARD = 124
const AROUND = 170
const TURN_MS = 12_000

const fits = () => window.innerWidth < 900 ? Infinity : Math.max(2, Math.floor((window.innerHeight - AROUND) / CARD))

/**
 * «Табло» — монитор на стене мастерской: что просрочено, что сдать сегодня и завтра, на каком этапе и у кого. Нажимать некому, поэтому
 * не поместилось — листается само; данные обновляет кабинет раз в минуту. Цен нет: его видят все, кто зашёл.
 */
export function LabWall({ offline }: { offline: boolean }) {
  const { lang, works } = useLab()
  const t = translator<keyof typeof TEXTS.ru>(TEXTS, lang)
  const [now, setNow] = useState(() => new Date())
  const [per, setPer] = useState(fits)
  useWakeLock(true)
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 5000)
    const resized = () => setPer(fits())
    window.addEventListener('resize', resized)
    return () => {
      clearInterval(timer)
      window.removeEventListener('resize', resized)
    }
  }, [])
  const today = todayIn(now)
  const turn = Math.floor(now.getTime() / TURN_MS)
  const full = document.fullscreenEnabled ? () => void document.documentElement.requestFullscreen().catch(() => undefined) : null
  const leave = () => { if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined) }
  return (
    <main className="lab-app lab-wall">
      <header>
        <h1>{dayTitle(lang, today)}</h1>
        {offline && <p role="status">{t('offline')}</p>}
        <strong className="num">{timeOf(now.toISOString())}</strong>
        {full && <button type="button" className="btn" onClick={full}><LabIcon name="external" size={18} />{t('full')}</button>}
        <a className="btn" href="#/orders" aria-label={t('close')} title={t('close')} onClick={leave}><LabIcon name="close" size={20} /></a>
      </header>
      <div className="lab-wall-cols">
        {COLUMNS.map((c) => {
          const list = works.filter((w) => making(w) && whenOf(w.dueOn, today) === c)
          const pages = Math.max(1, Math.ceil(list.length / per))
          const at = turn % pages
          return (
            <section key={c} className={`is-${c}`} aria-label={t(c)}>
              <h2>{t(c)}<span className="num">{list.length}</span>{pages > 1 && <small>{t('page', { a: at + 1, b: pages })}</small>}</h2>
              {list.length === 0 ? <p>{t('none')}</p> : <ul>{(pages > 1 ? list.slice(at * per, (at + 1) * per) : list).map((w) => <WallCard key={w.key} work={w} late={c === 'late'} />)}</ul>}
            </section>
          )
        })}
      </div>
    </main>
  )
}

function WallCard({ work: w, late }: { work: Work; late: boolean }) {
  const { lang, data } = useLab()
  const names = data.techs.map((x) => x.name)
  const now = w.steps?.now ?? []
  const who = now.length > 0 ? now.map((n) => n.tech ? `${n.name} — ${shortNames(n.tech, names)}` : `${n.name} — ${stageText(lang)('nobody')}`).join(', ') : w.makers ? shortNames(w.makers, names) : null
  const due = late ? w.dueOn && shortDay(lang, w.dueOn) : w.dueAt?.slice(0, 5)
  return (
    <li>
      <p><b className="num">№ {w.number}</b><span>{shortClinic(w.clinic)}</span>{due && <strong className="num">{due}</strong>}</p>
      <p>{w.brief}</p>
      <p><em>{stageName(lang, w.stage, false)}</em>{who}</p>
    </li>
  )
}
