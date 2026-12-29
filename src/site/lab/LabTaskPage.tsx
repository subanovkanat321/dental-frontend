import { useEffect, useId, useState } from 'react'

import type { Schemas } from '../../api/client'
import { ask } from '../../lib/confirm'
import { somText } from '../../lib/time'
import type { LinkLang } from '../linkPage'
import { getJson, sendSite } from '../web'
import { useLab } from './labContext'
import { LabFiles } from './LabFiles'
import { LabIcon } from './LabIcon'
import { LabOwnWork } from './LabOwnWork'
import { DueBadge } from './LabStage'
import { stageText, taskTime } from './labStageTexts'
import { useTaskDone } from './labTaskDone'
import type { LabTask } from './LabTaskText'
import { teamError, teamText } from './labTeamTexts'
import { LabCard, LabPage } from './LabUi'
import { LabWork } from './LabWork'

type One = Schemas['LabTeamViewsMyTask']

/** Одно задание: начать, поставить на паузу, сдать; рядом — вся работа с зубами рисунком, а у этапа — ещё и путь: кто делал до него и кто ждёт. */
export function LabTaskPage({ id }: { id: number }) {
  const { lang, tr: at, reload, go } = useLab()
  const tr = teamText(lang)
  const st = stageText(lang)
  const done = useTaskDone()
  const onBack = () => { void reload(); go('#/mine', true) }
  const [one, setOne] = useState<One | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    void getJson<One>(`/web/l/tasks/${id}`).then(({ status, data }) => {
      if (data) setOne(data)
      else setError(teamText(lang)(status === 0 ? 'offline' : 'failed'))
    })
  }, [id, lang])
  const send = async (what: 'status' | 'take', status?: 'IN_WORK' | 'PAUSED' | 'DONE') => {
    setBusy(true)
    setError(null)
    const r = await sendSite<One>('POST', `/web/l/tasks/${id}/${what}`, status && { status })
    setBusy(false)
    if (!r.data) return setError(teamError(r, lang))
    // Сдал — сразу к следующему заданию
    if (status === 'DONE') {
      done(r.data.task)
      return onBack()
    }
    setOne(r.data)
    void reload()
  }
  /** Убрать свою операцию или вернуть этап: его возьмёт другой. */
  const giveBack = async (question: string, ok: string) => {
    if (!await ask(question, { ok, cancel: tr('cancel'), danger: true })) return
    setBusy(true)
    const r = await sendSite('DELETE', `/web/l/tasks/${id}`)
    setBusy(false)
    if (r.data) onBack()
    else setError(teamError(r, lang))
  }
  const task = one?.task
  const free = task != null && task.techId == null
  // Этап — это одна работа заказа: когда их несколько, говорим, какая
  const several = (one?.own?.works ?? one?.order?.works ?? []).length > 1
  const mine = several && task?.step != null ? task.line : undefined
  return (
    <LabPage title={task ? task.operation ?? task.work : at('mine')} sub={task && `№ ${task.number} · ${task.clinicName}`} back={{ href: '#/mine', label: tr('backMine') }}>
      {!one && !error && <p className="hint">{at('loading')}</p>}
      {error && <p className="error" role="alert">{error}</p>}
      {task && (
        <div className="lab-cols is-even is-task">
          <div className="lab-col">
            <LabCard title={free ? st('freeOne') : tr('yours')} className="is-status">
              {mine != null && task.operation && <p className="lab-worktitle">{task.work}</p>}
              <About task={task} />
              {one.address && <Address address={one.address} />}
              {task.live ? <Steps task={task} busy={busy} onSend={(what, status) => void send(what, status)} /> : task.status !== 'DONE' && <p role="status">{tr('goneOrder')}</p>}
              {task.live && task.proposed && <button type="button" className="btn lab-quiet" disabled={busy} onClick={() => void giveBack(tr('withdrawAsk', { name: task.operation ?? '' }), tr('withdraw'))}>{tr('withdraw')}</button>}
              {task.live && !free && task.step != null && task.status !== 'DONE' && <button type="button" className="btn lab-quiet" disabled={busy} onClick={() => void giveBack(st('giveBackAsk'), st('giveBackOk'))}>{st('giveBack')}</button>}
            </LabCard>
            {one.stages.length > 1 && <Path stages={one.stages} />}
            {task.live && !free && <LabFiles path={`/web/l/tasks/${id}`} />}
            {task.live && !free && !task.waiting && task.kind !== 'DELIVERY' && <OwnOperation id={id} lang={lang} onDone={onBack} />}
          </div>
          {(one.order || one.own) && <div className="lab-col">{one.order && <LabWork page={one.order} lang={lang} mine={mine} />}{one.own && <LabOwnWork lang={lang} job={one.own} mine={mine} />}</div>}
        </div>
      )}
    </LabPage>
  )
}

/** Сколько за это заплатят, срок и сколько уже ушло времени. */
function About({ task: t }: { task: LabTask }) {
  const { lang, today } = useLab()
  const tr = teamText(lang)
  const active = t.live && t.status !== 'DONE'
  const time = taskTime(lang, t)
  return (
    <>
      <p className="lab-mine-sum">
        {t.amountSom != null && <strong className="num">{somText(t.amountSom)}</strong>}
        <span className="hint">{t.proposed ? tr('unitsN', { n: t.units }) : t.amountSom == null ? t.kind !== 'DELIVERY' && tr('noSum') : t.units > 1 && `${t.units} × ${somText(t.rateSom!)}`}</span>
      </p>
      <p className="lab-flags">
        {active && t.urgent && <span className="lab-flag is-urgent">{tr('urgent')}</span>}
        {t.proposed && <span className="lab-flag">{tr('waiting')}</span>}
        {active && t.dueOn && <DueBadge lang={lang} today={today} dueOn={t.dueOn} dueAt={t.dueAt} />}
        {time && <span className="hint">{time}</span>}
        {t.waiting && t.waitsFor && <span className="lab-waits">{stageText(lang)('waitsFor', { name: t.waitsFor })}</span>}
      </p>
      {t.proposed && <p className="hint">{tr('proposedMine')}</p>}
    </>
  )
}

/** Курьеру: куда ехать и кому звонить. Адреса нет — только телефон. */
function Address({ address: a }: { address: Schemas['LabTeamViewsAddress'] }) {
  const { lang } = useLab()
  const tr = teamText(lang)
  if (!a.address && !a.phone) return null
  return (
    <>
      <p>{a.address ?? <span className="hint">{tr('noAddress')}</span>}</p>
      <div className="lab-btns">
        {a.phone && <a className="btn" href={`tel:+${a.phone}`}><LabIcon name="phone" size={18} />{tr('callClinic')}</a>}
        {a.address && <a className="btn" href={`https://2gis.kg/search/${encodeURIComponent(a.address)}`} target="_blank" rel="noopener noreferrer"><LabIcon name="external" size={18} />{tr('onMap')}</a>}
      </div>
    </>
  )
}

/** Крупные кнопки — их нажимают в перчатках: главное слева, пауза рядом. Ждёт этап до него — нажимать нечего. */
function Steps({ task: t, busy, onSend }: { task: LabTask; busy: boolean; onSend: (what: 'status' | 'take', status?: 'IN_WORK' | 'PAUSED' | 'DONE') => void }) {
  const { lang } = useLab()
  const tr = teamText(lang)
  const st = stageText(lang)
  const button = (label: string, status: 'IN_WORK' | 'PAUSED' | 'DONE', primary = false) => (
    <button type="button" className={primary ? 'btn primary' : 'btn'} disabled={busy} onClick={() => onSend('status', status)}>{status === 'DONE' && <LabIcon name="check" size={18} />}{label}</button>
  )
  if (t.waiting || t.paidAt) return null
  const paused = t.startedAt != null && !t.running
  return (
    <div className="lab-bigstep">
      {t.techId == null ? <button type="button" className="btn primary" disabled={busy} onClick={() => onSend('take')}>{st('takeIt')}</button>
        : t.status === 'NEW' ? <>{button(st('begin'), 'IN_WORK', true)}{button(tr('finish'), 'DONE')}</>
          : t.status === 'IN_WORK' ? <>{button(tr('finish'), 'DONE', true)}{paused ? button(st('goOn'), 'IN_WORK') : button(st('pause'), 'PAUSED')}</>
            : button(tr('undoFinish'), 'IN_WORK')}
    </div>
  )
}

/** Путь работы глазами техника: что уже готово, где работа сейчас, где он сам и кому она уйдёт дальше. */
function Path({ stages }: { stages: One['stages'] }) {
  const { lang } = useLab()
  const st = stageText(lang)
  return (
    <LabCard title={st('path')}>
      <ol className="lab-path">
        {stages.map((s, i) => (
          <li key={i} className={`lab-path-step is-${s.status === 'DONE' ? 'done' : s.open ? 'now' : 'wait'}`} aria-current={s.current ? 'step' : undefined}>
            <span className="lab-step-dot" aria-hidden="true">{s.status === 'DONE' ? <LabIcon name="check" size={16} /> : i + 1}</span>
            <span className="lab-stage-text"><strong>{s.name}</strong>{(s.mine || s.tech) && <small>{s.mine ? st('you') : s.tech}</small>}</span>
          </li>
        ))}
      </ol>
    </LabCard>
  )
}

/** Техник сделал в наряде ещё операцию: добавляет сам, а подтверждает и ставит ставку руководитель. */
function OwnOperation({ id, lang, onDone }: { id: number; lang: LinkLang; onDone: () => void }) {
  const tr = teamText(lang)
  const hint = useId()
  const [open, setOpen] = useState(false)
  const [operation, setOperation] = useState('')
  const [units, setUnits] = useState('1')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const n = Number(units)
  const valid = operation.trim() !== '' && Number.isInteger(n) && n >= 1 && n <= 99
  if (!open) return <button type="button" className="btn lab-start-btn" onClick={() => setOpen(true)}><LabIcon name="plus" size={18} />{tr('addOwn')}</button>
  const send = async () => {
    setBusy(true)
    const r = await sendSite('POST', `/web/l/tasks/${id}/operation`, { operation: operation.trim(), units: n })
    setBusy(false)
    if (r.data) onDone()
    else setError(teamError(r, lang))
  }
  return (
    <LabCard title={tr('addOwn')}>
      <p className="hint small" id={hint}>{tr('addOwnHint')}</p>
      <form className="lab-task-form" onSubmit={(e) => { e.preventDefault(); if (valid) void send() }}>
        <div className="lab-task-pair is-text">
          <label className="field"><span>{tr('operation')}</span>
            <input required maxLength={60} value={operation} aria-describedby={hint} onChange={(e) => setOperation(e.target.value)} />
          </label>
          <label className="field"><span>{tr('units')}</span>
            <input type="number" inputMode="numeric" min={1} max={99} value={units} onChange={(e) => setUnits(e.target.value)} />
          </label>
        </div>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="lab-task-actions">
          <button type="submit" className="btn primary" disabled={busy || !valid}>{tr('addOwnSend')}</button>
          <button type="button" className="btn" onClick={() => setOpen(false)}>{tr('cancel')}</button>
        </div>
      </form>
    </LabCard>
  )
}
