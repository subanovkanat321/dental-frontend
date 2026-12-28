import { useQuery } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'

import { api, ApiError, unwrap } from '../api/client'
import { copyText } from '../lib/clipboard'
import { ask } from '../lib/confirm'
import { plural } from '../lib/plural'
import { openLink } from '../lib/telegram'
import { useClosePoll, useCreatePoll, useOverview, useVote, type Channel, type Poll } from './api'
import { markReadyPollSent, READY_POLLS, sentReadyPolls, type ReadyPoll } from './readyPolls'

/**
 * «Кто здесь» (2026-12-17, владелец: «сейчас просто и скромно»): кружки с инициалами последних писавших и строка «В Tish —
 * 38 коллег из 12 клиник · 5 сегодня писали». Видно, что сообщество живое. Только имена сотрудников — пациентов здесь нет.
 */
export function WhoIsHere() {
  const o = useOverview().data
  if (!o || o.people === 0) return null
  return (
    <div className="community-here">
      {o.faces.length > 0 && (
        <span className="community-faces" aria-hidden="true">
          {o.faces.map((f, i) => <i key={i} className={`community-face tone-${i % 5}`}>{f}</i>)}
        </span>
      )}
      <p>
        В Tish — <b>{o.people} {plural(o.people, 'коллега', 'коллеги', 'коллег')}</b> из {o.clinics} {plural(o.clinics, 'клиники', 'клиник', 'клиник')}
        {o.today > 0 && <span className="community-today"> · {o.today} сегодня {plural(o.today, 'писал', 'писали', 'писали')}</span>}
      </p>
    </div>
  )
}

/**
 * «📊 Тема недели» (V457): вопрос команды Tish и варианты одним касанием. Пока сам не ответил — чужих голосов не видно
 * (сначала своё мнение); ответил — полоски с процентами, свой вариант отмечен, передумал — нажать другой.
 * С 2026-12-17 (владелец: «много места занимает») — не в колонке каналов, а закреплена сверху канала «Общий» одной строкой:
 * нажали — раскрылись варианты, ответили — снова строка. Команде Tish там же «Новая тема» и «Готовые темы».
 */
export function WeeklyPoll({ channels, channelId, moderator, onDiscuss }: {
  channels: Channel[]; channelId: number; moderator: boolean; onDiscuss: (channelId: number) => void
}) {
  const poll = useOverview().data?.poll
  const [open, setOpen] = useState(false)
  // Форма новой темы: пустая или из готовой («Изменить»); «📋 Готовые темы» — список для команды Tish
  const [creating, setCreating] = useState<ReadyPoll | 'blank' | null>(null)
  const [ready, setReady] = useState(false)
  if (creating) {
    return <NewPollForm key={creating === 'blank' ? 'blank' : creating.id} channels={channels} replaces={Boolean(poll)}
      draft={creating === 'blank' ? undefined : creating} onDone={() => setCreating(null)} />
  }
  if (ready) {
    return <ReadyPolls channels={channels} replaces={Boolean(poll)} onEdit={(p) => { setReady(false); setCreating(p) }} onDone={() => setReady(false)} />
  }
  const teamButtons = moderator && (
    <span className="community-poll-team">
      <button type="button" className="link" onClick={() => setCreating('blank')}>＋ {poll ? 'Новая тема' : 'Тема недели'}</button>
      <button type="button" className="link" onClick={() => setReady(true)}>📋 Готовые темы</button>
    </span>
  )
  if (!poll) return teamButtons ? <div className="community-pin">{teamButtons}</div> : null
  if (open) {
    return (
      <PollCard poll={poll} moderator={moderator} onClose={() => setOpen(false)} onVoted={() => setOpen(false)}
        onDiscuss={poll.channelId === channelId ? undefined : onDiscuss} />
    )
  }
  return (
    <div className="community-pin">
      <button type="button" className="community-pin-line" aria-expanded="false" onClick={() => setOpen(true)}
        aria-label={`Тема недели: ${poll.question} — ${poll.myVote != null ? 'итоги' : 'ответить'}`}>
        <span aria-hidden="true">📊</span>
        <span className="community-pin-text"><b>Тема недели:</b> {poll.question}</span>
        <span className="community-pin-go">{poll.myVote != null ? 'Итоги' : 'Ответить'} ›</span>
      </button>
      {teamButtons}
    </div>
  )
}

/**
 * «📋 Готовые темы» — команде Tish: вопрос и варианты; «Отправить» — после подтверждения сразу всем, «Изменить» — в форму.
 * Уже заданные с этого устройства помечены «✓ задавали» — чтобы не повторяться.
 */
function ReadyPolls({ channels, replaces, onEdit, onDone }: {
  channels: Channel[]; replaces: boolean; onEdit: (p: ReadyPoll) => void; onDone: () => void
}) {
  const create = useCreatePoll()
  const [sent, setSent] = useState(sentReadyPolls)
  const title = (slug: string) => channels.find((c) => c.slug === slug)?.title ?? 'Общий'
  const send = async (p: ReadyPoll) => {
    const ok = await ask(`Отправить всем клиникам тему «${p.question}»?${replaces ? ' Текущая тема закроется.' : ''}`, { ok: 'Отправить' })
    if (!ok) return
    create.mutate({ question: p.question, options: p.options, channel: p.channel ?? 'general' }, {
      onSuccess: () => {
        markReadyPollSent(p.id)
        setSent(sentReadyPolls())
        onDone()
      },
    })
  }
  const error = create.error as ApiError | null
  return (
    <section className="community-poll community-ready" aria-label="Готовые темы">
      <div className="community-ready-head">
        <p className="community-poll-label">📋 Готовые темы</p>
        <button type="button" className="link" onClick={onDone}>Закрыть</button>
      </div>
      <p className="hint small">Сами не уходят: выберите тему и нажмите «Отправить» — или «Изменить», чтобы поправить текст.</p>
      {error && <p className="error small" role="alert">{Object.values(error.fieldErrors)[0] ?? error.message}</p>}
      <ul className="community-ready-list">
        {READY_POLLS.map((p) => (
          <li key={p.id} className={sent.includes(p.id) ? 'sent' : undefined}>
            <b>{p.question}</b>
            <span className="hint small">{p.options.join(' · ')} — обсуждение в «{title(p.channel ?? 'general')}»</span>
            <span className="community-ready-actions">
              {sent.includes(p.id) && <span className="hint small">✓ задавали</span>}
              <button type="button" className="btn small primary" disabled={create.isPending} aria-label={`Отправить: ${p.question}`}
                onClick={() => void send(p)}>Отправить</button>
              <button type="button" className="btn small" aria-label={`Изменить: ${p.question}`} onClick={() => onEdit(p)}>Изменить</button>
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}

function PollCard({ poll, moderator, onClose, onVoted, onDiscuss }: {
  poll: Poll; moderator: boolean; onClose: () => void; onVoted: () => void; onDiscuss?: (channelId: number) => void
}) {
  const vote = useVote()
  const close = useClosePoll()
  const answered = poll.myVote != null
  // Команде Tish голоса видны сразу, но пока никто не ответил — без «0%» у всех вариантов: выглядит пусто
  const shown = answered || (moderator && poll.total > 0)
  const max = Math.max(1, ...poll.options.map((o) => o.votes ?? 0))
  const closePoll = async () => {
    if (await ask('Закрыть «Тему недели»? Она пропадёт у всех.', { ok: 'Закрыть' })) close.mutate(poll.id)
  }
  return (
    <section className="community-poll" aria-label="Тема недели">
      <div className="community-ready-head">
        <p className="community-poll-label">📊 Тема недели</p>
        <button type="button" className="link" onClick={onClose}>Свернуть</button>
      </div>
      <h3>{poll.question}</h3>
      <ul className="community-poll-options">
        {poll.options.map((o, i) => {
          const votes = o.votes ?? 0
          const pct = poll.total ? Math.round((votes / poll.total) * 100) : 0
          const mine = poll.myVote === i
          return (
            <li key={i}>
              <button type="button" className={['community-poll-option', shown && 'shown', mine && 'mine', shown && votes === max && votes > 0 && 'lead'].filter(Boolean).join(' ')}
                aria-pressed={mine} disabled={vote.isPending} onClick={() => { if (!mine) vote.mutate({ pollId: poll.id, option: i }, { onSuccess: onVoted }) }}>
                {shown && <span className="community-poll-bar" style={{ width: `${pct}%` }} aria-hidden="true" />}
                <span className="community-poll-text">{mine && '✓ '}{o.text}</span>
                {shown && <span className="community-poll-pct">{pct}%</span>}
              </button>
            </li>
          )
        })}
      </ul>
      {vote.isError && <p className="error small" role="alert">{(vote.error as ApiError).message}</p>}
      <div className="community-poll-foot">
        <span className="hint small">
          {poll.total ? `Ответили ${poll.total} ${plural(poll.total, 'коллега', 'коллеги', 'коллег')}` : 'Ответьте первым'}
          {answered ? ' · передумали — нажмите другой' : ' · голоса коллег — после ответа'}
        </span>
        {onDiscuss && <button type="button" className="link" onClick={() => onDiscuss(poll.channelId)}>💬 Обсудить в канале «{poll.channelTitle}»</button>}
      </div>
      {moderator && (
        <div className="community-poll-team">
          <button type="button" className="link danger" onClick={() => void closePoll()}>Закрыть тему</button>
        </div>
      )}
    </section>
  )
}

/** Команда Tish: вопрос, 2–6 вариантов и канал для обсуждения. Новая тема закрывает прежнюю. */
function NewPollForm({ channels, replaces, draft, onDone }: { channels: Channel[]; replaces: boolean; draft?: ReadyPoll; onDone: () => void }) {
  const create = useCreatePoll()
  const open = channels.filter((c) => !c.teamOnly)
  const [question, setQuestion] = useState(draft?.question ?? '')
  const [options, setOptions] = useState(draft ? [...draft.options] : ['', '', ''])
  const [channel, setChannel] = useState(open.find((c) => c.slug === (draft?.channel ?? 'general'))?.slug ?? open[0]?.slug ?? 'general')
  const error = create.error as ApiError | null
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (replaces && !(await ask('Новая тема закроет текущую — голоса в ней останутся, но её больше не увидят. Продолжить?', { ok: 'Задать новую' }))) return
    create.mutate({ question: question.trim(), options: options.map((o) => o.trim()).filter(Boolean), channel }, {
      onSuccess: () => {
        if (draft) markReadyPollSent(draft.id)
        onDone()
      },
    })
  }
  return (
    <form className="community-poll community-poll-form" aria-label="Новая тема недели" onSubmit={(e) => void submit(e)}>
      <p className="community-poll-label">📊 Новая тема недели</p>
      <label>Вопрос коллегам
        <input value={question} maxLength={200} onChange={(e) => setQuestion(e.target.value)} placeholder="Чем пломбируете жевательные зубы?" required />
      </label>
      {options.map((o, i) => (
        <label key={i}>Вариант {i + 1}
          <input value={o} maxLength={80} onChange={(e) => setOptions((all) => all.map((x, j) => (j === i ? e.target.value : x)))} />
        </label>
      ))}
      {options.length < 6 && <button type="button" className="link" onClick={() => setOptions((all) => [...all, ''])}>＋ Ещё вариант</button>}
      <label>Где обсуждать
        <select value={channel} onChange={(e) => setChannel(e.target.value)}>
          {open.map((c) => <option key={c.slug} value={c.slug}>{c.emoji} {c.title}</option>)}
        </select>
      </label>
      {error && <p className="error small" role="alert">{Object.values(error.fieldErrors)[0] ?? error.message}</p>}
      <div className="community-poll-team">
        <button type="submit" className="btn small primary" disabled={create.isPending}>Задать всем</button>
        <button type="button" className="btn small" onClick={onDone}>Отмена</button>
      </div>
    </form>
  )
}

/**
 * «🤝 Позвать коллегу в Tish»: руководителю — ссылка его клиники (/join?ref=…, приглашённые засчитываются клинике),
 * остальным — регистрация с меткой «из сообщества». «Отправить» — меню телефона, на компьютере — WhatsApp; «Скопировать».
 * Код клиники спрашиваем только у руководителя: остальным сервер отвечает 403 (лишняя ошибка в консоли у каждого врача).
 */
export function InviteColleague({ admin }: { admin: boolean }) {
  const ref = useQuery({ queryKey: ['clinic-referral'], queryFn: () => unwrap(api.GET('/api/clinic/referral')), retry: false, enabled: admin })
  const [note, setNote] = useState('')
  const link = ref.data ? `${window.location.origin}/join?ref=${ref.data.code}` : `${window.location.origin}/start?from=community`
  const text = `Здравствуйте! Мы работаем в Tish: запись пациентов, карта зубов, касса и склад, а ещё сообщество врачей. Попробуйте — подключение за пару минут: ${link}`
  const share = () => {
    if (typeof navigator.share === 'function') {
      navigator.share({ title: 'Tish', text }).catch(() => {})
    } else {
      openLink(`https://wa.me/?text=${encodeURIComponent(text)}`)
    }
  }
  return (
    <section className="community-invite" aria-label="Позвать коллегу">
      <p className="community-invite-title"><span aria-hidden="true">🤝</span> <b>Позвать коллегу в Tish</b></p>
      <div className="community-invite-actions">
        <button type="button" className="btn small primary" onClick={share}>Отправить ссылку</button>
        <button type="button" className="btn small" onClick={() => void copyText(link).then((ok) => setNote(ok ? 'Ссылка скопирована' : 'Не получилось — скопируйте вручную: ' + link))}>Скопировать</button>
      </div>
      {note && <p className="hint small" role="status">{note}</p>}
    </section>
  )
}
