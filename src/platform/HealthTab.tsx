import { useQuery } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'

import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { dateOf, shortDate } from '../lib/time'
import { Loading } from '../layout/Loading'
import { mbText, uptimeText } from './serverHealth'
import { WhatsAppHealth } from './WhatsAppHealth'

type Health = Schemas['HealthServiceHealth']
type Job = Schemas['HealthServiceJob']
type Files = Schemas['HealthServiceFiles']
type Daily = Schemas['HealthServiceDaily']
type Send = Schemas['HealthServiceSend']
type LogResult = Schemas['LogSearchResult']

const when = (instant?: string) => (instant ? shortDate(instant, true) : '—')

const JOB_STATUS: Record<string, [string, string]> = {
  SUCCESS: ['успешно', 's-ok'],
  ERROR: ['ошибка', 's-bad'],
  STARTED: ['идёт', 's-request'],
  NONE: ['ещё не запускалась', 's-quiet'],
}

/** Строка «что — значение»: тон — ok / bad / wait. */
/** Версия по дате сборки («2026.12.19»): «0.0.1-SNAPSHOT» из pom ничего не говорит; нет даты сборки — как пришло с сервера. */
function versionLabel(app: { version?: string; builtAt?: string }): string {
  return app.builtAt ? dateOf(app.builtAt).replaceAll('-', '.') : (app.version ?? '—')
}

function Row({ name, children, tone }: { name: string; children: React.ReactNode; tone?: 'ok' | 'bad' | 'wait' }) {
  return (
    <tr>
      <th scope="row">{name}</th>
      <td className={tone ? `tone-${tone}` : undefined}>{children}</td>
    </tr>
  )
}

/**
 * «Здоровье» — только владелец платформы (сервер отвечает 403 остальным): жив ли сервер, база, бэкап,
 * суточные рассылки и задачи по расписанию, Telegram (webhook и отправка), очередь уведомлений, почта, ИИ и
 * ошибки 5xx за сутки; ниже — строки лога по номеру запроса из
 * оповещения. Данных пациентов тут нет: только числа, времена, классы ошибок и шаблоны путей.
 */
/** Режим бота словами: «режим off» владельцу ничего не говорит. */
const TG_MODE: Record<string, string> = {
  off: 'бот выключен (режим off) — сообщения не принимаются и не уходят',
  polling: 'бот спрашивает Telegram сам (polling), без webhook',
}

export function HealthTab() {
  const health = useQuery<Health, ApiError>({
    queryKey: ['platform-health'],
    queryFn: () => unwrap(api.GET('/api/platform/health')),
  })
  const h = health.data
  return (
    <>
      {/* «Проверить снова» — ссылкой в строке «Проверено …», а не одной кнопкой строкой-шапкой над карточкой */}
      <section className="card-block" aria-label="Здоровье сервера">
        <p className="hint small">{h ? `Проверено ${when(h.checkedAt)}. ` : ''}Раз в час то же проверяет сервер и пишет вам в бот, если что-то не так.{' '}
          <button type="button" className="link" disabled={health.isFetching} onClick={() => void health.refetch()}>
            {health.isFetching ? 'Проверяю…' : 'Проверить снова'}</button></p>
        {health.error && <p className="error" role="alert">{health.error.message}</p>}
        {health.isPending ? <Loading /> : h && (
          <>
            {(h.problems?.length ?? 0) > 0 ? (
              <div role="alert" aria-label="Сейчас не так">
                <p className="tone-bad strong">Сейчас не так:</p>
                <ul>{h.problems!.map((p) => <li key={p.code} className="tone-bad">{p.text}</li>)}</ul>
              </div>
            ) : <p className="tone-ok strong" role="status">Всё в порядке</p>}
          </>
        )}
      </section>
      {h && <Sections h={h} />}
      <WhatsAppHealth />
      <LogSearch />
    </>
  )
}

function Sections({ h }: { h: Health }) {
  const app = h.app
  const db = h.db
  const backup = h.backup
  const tg = h.telegram
  return (
    <>
      <section className="card-block">
        <h2>Приложение и база</h2>
        <table className="table" aria-label="Приложение и база">
          <tbody>
            {app && <>
              <Row name="Работает">{uptimeText(app.uptimeSeconds)} · запущено {when(app.startedAt)} (обновление или перезапуск)</Row>
              <Row name="Версия">{versionLabel(app)} · коммит {app.commit ?? 'не указан'}{app.builtAt ? ` · собрано ${when(app.builtAt)}` : ''}</Row>
              <Row name="Java">{app.java}</Row>
              <Row name="Память и процессор" tone={memoryTone(app.memoryUsedMb, app.memoryLimitMb)}>
                куча {app.heapUsedMb} из {app.heapMaxMb} МБ · вне кучи {app.nonHeapMb} МБ
                {app.memoryUsedMb != null && ` · контейнер ${app.memoryUsedMb}${app.memoryLimitMb != null ? ` из ${app.memoryLimitMb}` : ''} МБ`}
                {' '}· процессор {app.cpuPercent != null ? `${app.cpuPercent}%` : '—'} · ядер {app.processors}
              </Row>
              <Row name="Диск" tone={app.disk ? (app.disk.usedPercent > 85 ? 'bad' : 'ok') : undefined}>
                {app.disk ? `занято ${app.disk.usedPercent}% · свободно ${mbText(app.disk.freeMb)} из ${mbText(app.disk.totalMb)}` : 'не узнать'}
              </Row>
            </>}
            {db && (db.up ? (
              <Row name="База" tone={(db.queryMs ?? 0) > 1000 ? 'bad' : 'ok'}>
                отвечает за {db.queryMs} мс · {mbText(db.sizeMb ?? 0)} · соединений {db.connections}
                {db.poolMax != null && ` · пул приложения: занято ${db.poolActive ?? 0} из ${db.poolMax}`}
              </Row>
            ) : <Row name="База" tone="bad">недоступна ({db.error})</Row>)}
            <Row name="Последний бэкап" tone={!backup?.lastAt ? 'wait' : backup.stale ? 'bad' : 'ok'}>
              {!backup ? '—' : backup.lastAt
                ? `${when(backup.lastAt)} · ${backup.ageHours} ч назад · ${mbText(backup.sizeMb ?? 0)} · ${backup.offsite ? 'копия в R2 ушла' : 'только на сервере'}`
                : 'отметок нет — обновите deploy/backup.sh на сервере (RUNBOOK, «Бэкап»)'}
            </Row>
            {h.files && <FilesRow files={h.files} />}
            {h.sessionSecret != null && (
              <Row name="Вход на сайт" tone={h.sessionSecret ? 'ok' : 'bad'}>
                {h.sessionSecret ? 'подписан своим ключом (SESSION_SECRET)' : 'SESSION_SECRET не задан — ключ от токена бота'}
              </Row>
            )}
          </tbody>
        </table>
      </section>
      <section className="card-block">
        <h2>Связи</h2>
        <table className="table" aria-label="Связи">
          <tbody>
            {tg && (tg.mode !== 'webhook' ? <Row name="Telegram" tone={tg.mode === 'off' ? 'wait' : undefined}>{TG_MODE[tg.mode ?? ''] ?? `режим ${tg.mode}`}</Row> : tg.error
              ? <Row name="Telegram" tone="wait">не удалось спросить Telegram ({tg.error})</Row>
              : (
                <Row name="Telegram" tone={tg.webhookSet === false ? 'bad' : 'ok'}>
                  {tg.webhookSet === false ? 'webhook не установлен' : 'webhook установлен'} · ждут доставки {tg.pendingUpdates ?? 0}
                  {tg.lastErrorAt && ` · последняя ошибка ${when(tg.lastErrorAt)}${tg.lastError ? `: ${tg.lastError}` : ''}`}
                </Row>
              ))}
            {tg?.send && <SendRow send={tg.send} />}
            {h.notifications && (
              <Row name="Очередь уведомлений" tone={h.notifications.rejected > 0 ? 'wait' : 'ok'}>
                ждут {h.notifications.queued} · отправляются {h.notifications.active}
                {h.notifications.rejected > 0 ? ` · не поставлено с запуска ${h.notifications.rejected}, последний раз ${when(h.notifications.lastRejectedAt)}` : ' · переполнений не было'}
              </Row>
            )}
            {h.mail && (
              <Row name="Почта" tone={!h.mail.configured ? undefined : h.mail.failuresInRow > 0 ? 'wait' : 'ok'}>
                {h.mail.configured ? 'подключена' : 'не подключена'} · последнее письмо {when(h.mail.lastSentAt)}
                {h.mail.lastErrorAt && ` · ошибка ${when(h.mail.lastErrorAt)}${h.mail.lastError ? `: ${h.mail.lastError}` : ''}`}
                {h.mail.failuresInRow > 0 && ` · отказов подряд ${h.mail.failuresInRow}`}
              </Row>
            )}
            {h.ai && (
              <Row name="ИИ" tone={!h.ai.configured ? undefined : h.ai.pausedUntil || h.ai.errors24h > 0 ? 'wait' : 'ok'}>
                {h.ai.configured ? 'ключ есть' : 'ключа нет — ИИ выключен, тексты по шаблонам'} · удачный вызов {when(h.ai.lastOkAt)} · ошибок за сутки {h.ai.errors24h}
                {h.ai.pausedUntil && ` · пауза после ошибок подряд до ${when(h.ai.pausedUntil)} — тексты по шаблонам`}
                {h.ai.lastErrorAt && ` · последняя ${when(h.ai.lastErrorAt)}${h.ai.lastError ? ` (${h.ai.lastError})` : ''}`}
              </Row>
            )}
          </tbody>
        </table>
      </section>
      {h.errors && (
        <section className="card-block">
          <h2>Ошибки сервера за сутки: {h.errors.total24h}</h2>
          {(h.errors.top?.length ?? 0) > 0 ? (
            <table className="table" aria-label="Ошибки сервера за сутки">
              <thead><tr><th>Эндпоинт</th><th>Исключение</th><th>Раз</th><th>Последняя</th><th>Номер запроса</th></tr></thead>
              <tbody>
                {h.errors.top!.map((e) => (
                  <tr key={`${e.method} ${e.path} ${e.exception}`}>
                    <td className="nowrap">{e.method} {e.path}</td>
                    <td>{e.exception ?? '—'}</td>
                    <td className="num">{e.count}</td>
                    <td className="hint nowrap">{when(e.lastAt)}</td>
                    <td><code>{e.lastRequestId ?? '—'}</code></td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : <p className="hint">Ошибок 5xx не было.</p>}
        </section>
      )}
      {(h.daily?.length ?? 0) > 0 && <DailyJobs daily={h.daily!} />}
      {(h.jobs?.length ?? 0) > 0 && <Jobs jobs={h.jobs!} checkedAt={h.checkedAt} />}
    </>
  )
}

/** Контейнер занял больше 90% лимита — скоро OOM (ядро убьёт приложение). Без лимита — без тона. */
function memoryTone(used?: number, limit?: number): 'ok' | 'wait' | undefined {
  if (used == null || limit == null || limit <= 0) return undefined
  return used / limit > 0.9 ? 'wait' : 'ok'
}

/**
 * Исходящие в Telegram с запуска: последний удачный вызов, сетевые сбои подряд и «автомат» (после 5 сбоев подряд
 * 60 секунд не шлём) — сколько раз открывался. Открывался — часть уведомлений могла не уйти.
 */
function SendRow({ send: s }: { send: Send }) {
  const tone = s.unavailable ? 'bad' : s.opens > 0 ? 'wait' : 'ok'
  return (
    <Row name="Telegram: отправка" tone={tone}>
      {s.unavailable ? 'сейчас не отвечает — 60 с не шлём' : `последняя удачная ${when(s.lastOkAt)}`}
      {s.failuresInRow > 0 && ` · сбоев подряд ${s.failuresInRow}`}
      {s.opens > 0 ? ` · не отвечал ${s.opens} раз с запуска, последний ${when(s.lastOpenedAt)}` : ' · перебоев не было'}
      {s.lastFailureAt && ` · ошибка ${when(s.lastFailureAt)}${s.lastFailure ? `: ${s.lastFailure}` : ''}`}
    </Row>
  )
}

const DAILY_STATE: Record<string, [string, string]> = {
  DONE: ['отработала', 's-ok'],
  RUNNING: ['идёт', 's-request'],
  LATE: ['время прошло — догонит сама', 's-request'],
  STUCK: ['начата и не закончена', 's-bad'],
  MISSED: ['не отработала', 's-bad'],
  NEW: ['ещё не было', 's-quiet'],
  OFF: ['выключена', 's-quiet'],
}

/**
 * Суточные рассылки с догоном (напоминания пациентам, сводки врачам…): отработала ли последняя — сегодня, если
 * время уже прошло, иначе вчера. «Не отработала» — приложение лежало весь срок догона: RUNBOOK, «Пропущены вечерние
 * напоминания».
 */
function DailyJobs({ daily }: { daily: Daily[] }) {
  const failed = daily.filter((d) => d.state === 'MISSED' || d.state === 'STUCK').length
  return (
    <section className="card-block">
      <h2>Суточные рассылки</h2>
      <p className={failed ? 'tone-bad strong' : 'tone-ok strong'}>
        {failed ? `Не отработали: ${failed} из ${daily.length}` : `Все ${daily.length} в порядке`}</p>
      <table className="table" aria-label="Суточные рассылки">
        <thead><tr><th>Рассылка</th><th>День</th><th>Состояние</th></tr></thead>
        <tbody>
          {daily.map((d) => {
            const [text, chip] = DAILY_STATE[d.state ?? ''] ?? [d.state ?? '—', 's-quiet']
            return (
              <tr key={d.code}>
                <td><span>{d.name}<span className="hint small"> · {d.time}</span></span></td>
                <td className="nowrap">{d.day ? shortDate(d.day) : '—'}</td>
                <td><span><span className={`chip small ${chip}`}>{text}</span>
                  {d.finishedAt ? <span className="hint"> {when(d.finishedAt)}</span> : d.startedAt && <span className="hint"> начата {when(d.startedAt)}</span>}</span></td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </section>
  )
}

/**
 * Файлы пациентов и клиник (снимки, сканы): где хранятся новые — R2 или база, сколько старых уже перенесено в R2,
 * сколько в корзине (удалённые, 30 дней) и последняя ошибка R2 с запуска.
 */
function FilesRow({ files: f }: { files: Files }) {
  const tone = f.lastErrorAt ? 'wait' : f.storage === 'R2' && f.moved >= f.total ? 'ok' : undefined
  return (
    <Row name="Файлы" tone={tone}>
      {f.storage ?? '—'} · перенесено {f.moved} из {f.total} · в корзине {f.trash}
      {f.lastErrorAt && ` · ошибка ${when(f.lastErrorAt)}${f.lastError ? `: ${f.lastError}` : ''}`}
    </Row>
  )
}

/** Группы задач по коду (имя класса из HealthService.JOB_NAMES); неизвестный код — «Прочее». */
const JOB_GROUPS: [string, string[]][] = [
  ['Напоминания и сводки', ['AutoReminders', 'SoonReminders', 'RequestReminders', 'Reviews', 'NotifySchedule', 'PlatformExpenseReminders',
    'BillingReminders', 'SurveyInvites']],
  ['Контент', ['ContentBot', 'ContentAutoImport', 'InstagramTokens']],
  ['Сторожа и проверки', ['ServerErrorAlerts', 'ClientErrorAlerts', 'HealthAlerts', 'ErrorJournal', 'DailyJobs']],
  ['Файлы', ['FileMover', 'FileCleanup']],
  ['Чистка и архивы', ['WebSessions', 'SmsCodes', 'PhonePasswords', 'StaffMembers', 'TelegramUpdates', 'AiUsageArchive',
    'PendingBotActionCleanup']],
]
const OTHER_GROUP = 'Прочее'
const groupOf = (code?: string) => {
  const simple = (code ?? '').split('.')[0] ?? ''
  return JOB_GROUPS.find(([, codes]) => codes.includes(simple))?.[0] ?? OTHER_GROUP
}

/** Запуск опоздал больше чем на 15 минут (по часам сервера — checkedAt): задача должна была отработать, а не отработала (зависла или планировщик стоит). */
const OVERDUE_MS = 15 * 60_000

type JobTrouble = 'error' | 'overdue' | null
function jobTrouble(j: Job, now: number): JobTrouble {
  if (j.status === 'ERROR') return 'error'
  if (j.status !== 'STARTED' && j.nextRunAt && !Number.isNaN(now) && Date.parse(j.nextRunAt) < now - OVERDUE_MS) return 'overdue'
  return null
}

/** «все 33 в порядке» или «2 с ошибкой, 1 давно не запускалась». */
function jobsSummary(total: number, errors: number, overdue: number) {
  if (errors + overdue === 0) return `все ${total} в порядке`
  return [errors > 0 && `${errors} с ошибкой`, overdue > 0 && `${overdue} давно не ${overdue === 1 ? 'запускалась' : 'запускались'}`]
    .filter(Boolean).join(', ')
}

function JobTable({ jobs, label, now }: { jobs: Job[]; label: string; now: number }) {
  return (
    <table className="table" aria-label={label}>
      <thead><tr><th>Задача</th><th>Последний запуск</th><th>Следующий</th></tr></thead>
      <tbody>
        {jobs.map((j, i) => {
          const [status, chip] = JOB_STATUS[j.status ?? 'NONE'] ?? ['', 's-quiet']
          const late = jobTrouble(j, now) === 'overdue'
          return (
            // Код и расписание могут совпасть: «Напоминания пациентам» в 19:00 — общее время и «свой час» 19 (две задачи)
            <tr key={`${j.code}-${j.schedule}-${i}`}>
              {/* содержимое ячейки — одним span: на телефоне ячейка flex «подпись — значение», и куски не разъезжаются */}
              <td><span>{j.name}<span className="hint small"> · {j.schedule}</span></span></td>
              <td className="nowrap"><span><span className={`chip small ${chip}`}>{status}</span>
                {j.status !== 'NONE' && <span className="hint"> {when(j.lastRunAt)}</span>}
                {j.error && <span className="tone-bad"> {j.error}</span>}</span></td>
              <td className={late ? 'tone-bad nowrap' : 'hint nowrap'}>{when(j.nextRunAt)}{late && ' — опаздывает'}</td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}

/**
 * Задачи по расписанию: сверху сводка, задачи с ошибкой или опоздавшим запуском — сразу видны; остальные
 * свёрнуты и разложены по группам (напоминания, контент, сторожа, файлы, чистка).
 */
function Jobs({ jobs, checkedAt }: { jobs: Job[]; checkedAt?: string }) {
  const now = checkedAt ? Date.parse(checkedAt) : NaN
  const troubled = jobs.filter((j) => jobTrouble(j, now) != null)
    .sort((a, b) => (jobTrouble(a, now) === jobTrouble(b, now) ? 0 : jobTrouble(a, now) === 'error' ? -1 : 1))
  const errors = troubled.filter((j) => jobTrouble(j, now) === 'error').length
  const fine = jobs.filter((j) => jobTrouble(j, now) == null)
  const groups = [...JOB_GROUPS.map(([name]) => name), OTHER_GROUP]
    .map((name) => [name, fine.filter((j) => groupOf(j.code) === name)
      .sort((a, b) => (a.name ?? '').localeCompare(b.name ?? '', 'ru'))] as const)
    .filter(([, list]) => list.length > 0)
  return (
    <section className="card-block jobs-health">
      <h2>Задачи по расписанию</h2>
      <p className={troubled.length ? 'tone-bad strong' : 'tone-ok strong'}>
        Задачи: {jobsSummary(jobs.length, errors, troubled.length - errors)}</p>
      <p className="hint small">С последнего запуска приложения.</p>
      {troubled.length > 0 && <JobTable jobs={troubled} label="Задачи с проблемой" now={now} />}
      {fine.length > 0 && (
        <details>
          <summary>{troubled.length ? 'Остальные' : 'Все'} — в порядке ({fine.length})</summary>
          {groups.map(([name, list]) => (
            <div key={name} className="jobs-group">
              <h3>{name}</h3>
              <JobTable jobs={list} label={name} now={now} />
            </div>
          ))}
        </details>
      )}
    </section>
  )
}

/** Номер запроса из оповещения «⚠️ ошибок сервера» → строки лога этого запроса (не больше 200). */
function LogSearch() {
  const [input, setInput] = useState('')
  const [id, setId] = useState<string | null>(null)
  const result = useQuery<LogResult, ApiError>({
    queryKey: ['platform-health-logs', id],
    queryFn: () => unwrap(api.GET('/api/platform/health/logs', { params: { query: { requestId: id! } } })),
    enabled: id != null,
  })
  const submit = (e: FormEvent) => {
    e.preventDefault()
    setId(input.trim())
  }
  const r = result.data
  return (
    <section className="card-block">
      <h2>Поиск по номеру запроса</h2>
      <form className="form narrow" aria-label="Поиск по номеру запроса" onSubmit={submit}>
        <p className="hint">Номер — в оповещении об ошибках в боте и в таблице ошибок выше.</p>
        <label className="field"><span>Номер запроса</span>
          <input value={input} required placeholder="например, 3f9a2c41b7d0" onChange={(e) => setInput(e.target.value)} /></label>
        <button type="submit" className="btn primary" disabled={!input.trim() || result.isFetching}>Найти строки лога</button>
      </form>
      {result.error && <p className="error" role="alert">{result.error.fieldErrors.requestId ?? result.error.message}</p>}
      {result.isFetching && <Loading />}
      {r && !result.isFetching && (!r.available ? <p className="hint">Файл логов не подключён (так на ноутбуке; на сервере — /app/logs/dental.log).</p>
        : (r.lines?.length ?? 0) === 0 ? <p className="hint">Строк с номером {r.requestId} нет (искали в: {r.files?.join(', ')}).</p> : (
          <>
            <p className="hint small">Строк: {r.lines!.length}{r.truncated ? ' (показаны первые)' : ''} · файл: {r.files?.at(-1)}</p>
            <table className="table" aria-label="Строки лога">
              <tbody>
                {r.lines!.map((l, i) => (
                  <tr key={i}>
                    <td className="hint nowrap">{l.time ? shortDate(l.time, true) : ''}</td>
                    <td className={l.level === 'ERROR' ? 'tone-bad' : l.level === 'WARN' ? 'tone-wait' : 'hint'}>{l.level}</td>
                    <td>
                      {l.message}
                      {l.logger && <span className="hint small"> · {l.logger.split('.').at(-1)}</span>}
                      {l.error && <div className="tone-bad">{l.error}</div>}
                      {l.stack && <details><summary>Стек</summary><pre className="small">{l.stack}</pre></details>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        ))}
    </section>
  )
}
