import { somText, todayIn } from '../../lib/time'
import { sendSite } from '../web'
import { dayTitle } from './labAppTexts'
import { useLab } from './labContext'
import { LabIcon } from './LabIcon'
import { LabScanButton } from './LabScanButton'
import { LabShift } from './LabShift'
import { DueBadge } from './LabStage'
import { stageText, taskTime } from './labStageTexts'
import { useTaskDone } from './labTaskDone'
import type { LabTask } from './LabTaskText'
import { teamText } from './labTeamTexts'
import { LabCard, LabEmpty, LabPage } from './LabUi'

/**
 * «Мои задания» техника (V554 бэкенда): что делать и к какому сроку — срочное и просроченное первым, следующий шаг — кнопкой прямо в
 * строке; рядом свободные работы и что придёт, когда закончат до него. Сданное — в «Заработке». Наряд — без цены лаборатории и телефонов
 * клиники (их не отдаёт сервер), пациентов нет.
 */
export function LabTasks() {
  const { lang, tr: at, data } = useLab()
  const tr = teamText(lang)
  const st = stageText(lang)
  const tasks = data.mine?.tasks.filter((t) => t.status !== 'DONE') ?? []
  const free = data.mine?.free ?? []
  const earned = (data.mine?.earnedSom ?? 0) - (data.mine?.advanceSom ?? 0)
  const today = todayIn()
  const active = tasks.filter((t) => !t.waiting)
  const waiting = tasks.filter((t) => t.waiting)
  const rank = (t: LabTask) => t.urgent ? 0 : t.dueOn && t.dueOn <= today ? 1 : 2
  const group = (label: string, list: LabTask[], hint?: string) => list.length > 0 && (
    <LabCard title={label} count={list.length} hint={hint}>
      <ul className="lab-board">{[...list].sort((a, b) => rank(a) - rank(b)).map((t) => <TaskRow key={t.id} task={t} today={today} />)}</ul>
    </LabCard>
  )
  return (
    <LabPage title={at('mine')} sub={dayTitle(lang, today)} actions={<><LabShift /><LabScanButton /></>}>
      {earned > 0 && (
        <a className="lab-card lab-earnline" href="#/earned"><span className="lab-tile-ico tone-money"><LabIcon name="earned" /></span><span>{at('toPay')}</span><strong className="num">{somText(earned)}</strong><LabIcon name="next" size={18} /></a>
      )}
      <div className="lab-cols is-even">
        <div className="lab-col">
          {active.length === 0 && <LabEmpty icon="mine" title={tr('mineEmpty')} />}
          {group(tr('working'), active.filter((t) => t.status === 'IN_WORK'))}
          {group(tr('NEW'), active.filter((t) => t.status === 'NEW'))}
        </div>
        {free.length + waiting.length > 0 && <div className="lab-col">{group(st('freeList'), free, st('freeHint'))}{group(st('waitList'), waiting)}</div>}
      </div>
    </LabPage>
  )
}

/** Задание строкой: крупно — что сделать, ниже — работа целиком, наряд и сумма; срок и следующий шаг — справа. */
export function TaskRow({ task: t, today }: { task: LabTask; today: string }) {
  const { lang } = useLab()
  const tr = teamText(lang)
  const step = t.live && !t.waiting
  const time = t.live ? taskTime(lang, t) : null
  return (
    <li className={step ? 'lab-mytask has-step' : 'lab-mytask'}>
      <a href={`#/mine/${t.id}`}>
        <span className="lab-mytask-top"><strong>{t.operation ?? t.work}</strong>{step && t.dueOn && <DueBadge lang={lang} today={today} dueOn={t.dueOn} dueAt={t.dueAt} />}</span>
        {t.operation && <span>{t.work}</span>}
        {(t.urgent || t.proposed || !t.live) && (
          <span className="lab-flags">
            {t.live && t.urgent && <span className="lab-flag is-urgent">{tr('urgent')}</span>}
            {t.proposed && <span className="lab-flag">{tr('waiting')}</span>}
            {!t.live && <span className="lab-flag">{tr('cancelled')}</span>}
          </span>
        )}
        <span className="lab-mytask-foot hint">
          <span>№ {t.number} · {t.clinicName}</span>
          <span>{t.amountSom != null && <b className="num">{somText(t.amountSom)}</b>}{time && ` ${time}`}</span>
          {t.waiting && t.waitsFor && <span className="lab-waits">{stageText(lang)('waitsFor', { name: t.waitsFor })}</span>}
        </span>
      </a>
      {step && <NextStep task={t} />}
    </li>
  )
}

/** Следующий шаг одним нажатием: «Взять себе» → «Начать» → «Готово»; на паузе — «Продолжить». */
function NextStep({ task: t }: { task: LabTask }) {
  const { lang, busy, act, toast } = useLab()
  const st = stageText(lang)
  const done = useTaskDone()
  const free = t.techId == null
  const finish = !free && t.status === 'IN_WORK' && !(t.startedAt && !t.running)
  const text = free ? st('takeIt') : finish ? teamText(lang)('finish') : t.status === 'NEW' ? st('begin') : st('goOn')
  const go = async () => {
    const ok = await act(() => free ? sendSite('POST', `/web/l/tasks/${t.id}/take`) : sendSite('POST', `/web/l/tasks/${t.id}/status`, { status: finish ? 'DONE' : 'IN_WORK' }))
    if (!ok) return
    if (free) toast({ text: st('took') })
    else if (finish) done(t)
  }
  return <button type="button" className="btn small lab-next" disabled={busy} aria-label={`№ ${t.number}: ${text}`} onClick={() => void go()}>{finish && <LabIcon name="check" size={17} />}{text}</button>
}
