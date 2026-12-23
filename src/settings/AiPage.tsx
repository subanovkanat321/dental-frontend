import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { AiReadiness } from './AiReadiness'
import { BotTrial } from './BotTrial'
import { HandoffReasons } from './HandoffReasons'
import { SubHeader } from './SubHeader'

type Setting = Schemas['VisitReportControllerAiSetting']

/** Что клиника доверяет ИИ: у каждого своё согласие и свой адрес на сервере. */
const SWITCHES = [
  {
    key: 'visit-report-ai',
    path: '/api/clinic/visit-report-ai',
    title: 'ИИ пишет отчёты пациенту',
    hint: 'Личная часть «Сообщения после приёма», черновики ответов на вопросы пациентов и приглашений «Позвать снова» — понятнее и на языке пациента; уход дома всегда из памятки клиники. В ИИ уходят данные приёма (услуга, зубы, план, заметка) или причина приглашения (этапы плана, неявка, срок осмотра) — без имени и телефона пациента. Выключено — черновик по шаблону.',
  },
  {
    key: 'dictation-ai',
    path: '/api/clinic/dictation-ai',
    title: 'ИИ разбирает голосовую диктовку',
    hint: '«🎤 Сказать Альтрону» в карточке приёма раскладывает сказанное по карте зубов, плану и заметке. В ИИ уходит текст диктовки — без имени и телефона пациента (телефоны и почта в тексте скрываются), звук не отправляется. Выключено — текст диктовки попадает в заметку как есть.',
  },
  {
    key: 'post-ai',
    path: '/api/clinic/post-ai',
    title: 'ИИ для постов «до / после»',
    hint: 'В конструкторе «до / после»: «✨ Написать с ИИ» — текст поста, «✨ Подогнать кадр» — улыбки на двух фото одного размера и на одном месте. ИИ не меняет фото — только подбирает кадр и пишет текст. Только у пациентов с согласием на публикацию. В ИИ уходят уменьшенные копии двух выбранных фото и название процедуры — без имени и телефона пациента. Выключено — текст по шаблону, кадр вручную.',
  },
  {
    key: 'bot-ai',
    path: '/api/clinic/bot-ai',
    title: 'ИИ отвечает пациентам в боте',
    hint: 'Пациент пишет боту — ИИ сразу отвечает от имени клиники только по данным клиники: адрес, телефоны, часы, выходные, услуги и цены «от», врачи, предоплата, как записаться, ближайшие свободные окна — и даёт кнопку «Записаться на приём». Сам не записывает. Медицинское, жалобы, просьба позвать человека («администратор») — передаёт вам в «Пациенты → Вопросы». Все ответы ИИ видны там с пометкой «🤖 Ответил ИИ». В ИИ уходит текст сообщений пациента в этом чате (телефоны скрыты) — без имени, телефона и медкарты. Выключено — как раньше: вопросы сотрудникам. ИИ не работает (не ответил или временно недоступен), а переключатель включён — бот сам отвечает на частые вопросы по шаблону из данных клиники (адрес, часы, цены, запись) с пометкой «🤖 Автоответ по шаблону»; не узнал — передаёт вам.',
    warning: 'ИИ отвечает пациентам сам, без проверки сотрудником. Он не ставит диагнозы и не советует лечение, но может ошибиться — заполните «Клиника → О клинике, Рабочее время, Услуги и цены, Персонал» и время от времени просматривайте его ответы.',
    needsReports: true,
  },
  {
    key: 'bot-nudge',
    path: '/api/clinic/bot-nudge',
    title: 'Бот напоминает замолчавшим',
    hint: 'Человек спросил бота (цену, часы, «подумаю») и не записался — на следующий день, с 10:00 до 19:00, бот один раз вежливо пишет: «Подобрать вам удобное время? Ближайшее свободное: …» с кнопкой записи. Не пишет, если человек записался, писал после, вопрос ушёл вам или ему уже напоминали за 30 дней. Вопрос пациента в напоминании не повторяется. Только Telegram: в WhatsApp первым писать можно лишь шаблоном Meta.',
    needsBot: true,
  },
] as const

type Switch = (typeof SWITCHES)[number]

const REPORTS_KEY = 'visit-report-ai'

/**
 * «Настройки → Клиника в Tish → ИИ в клинике» (только админ клиники — сервер отвечает 403 остальным): отдельные
 * согласия — отчёты пациенту, разбор диктовки и посты «до / после». В диктовке сырой медицинский текст,
 * в постах — фото пациента, поэтому включение одного не включает другое. «ИИ отвечает пациентам в боте» —
 * только поверх «ИИ пишет отчёты пациенту» (общее согласие клиники): без него переключатель не нажать, а
 * выключили общий — сервер выключает и бот.
 */
export function AiPage({ onBack }: { onBack: () => void }) {
  return (
    <section className="schedule-main">
      <SubHeader title="ИИ в клинике" onBack={onBack} />
      <p className="hint">Что клиника доверяет ИИ (Claude). Каждое — отдельно; включает и выключает руководитель клиники.
        Если ИИ не работает (выключен, не ответил, временно недоступен), Tish сам составляет тексты по шаблонам из данных клиники и приёма.</p>
      <p className="hint ai-privacy">🔒 ИИ не видит имён и телефонов пациентов: имя Tish подставляет уже в готовый текст, а номера и почту
        в тексте вопроса или диктовки скрывает перед отправкой.</p>
      <AiReadiness />
      {SWITCHES.map((s) => <AiSwitch key={s.key} s={s} />)}
      <HandoffReasons />
      <BotTrial />
    </section>
  )
}

function AiSwitch({ s }: { s: Switch }) {
  const client = useQueryClient()
  const setting = useQuery<Setting, ApiError>({
    queryKey: [s.key],
    queryFn: () => unwrap(api.GET(s.path)),
  })
  const turn = useMutation<Setting, ApiError, boolean>({
    mutationFn: (on) => unwrap(api.PUT(s.path, { body: { on } })),
    onSuccess: (now) => {
      client.setQueryData([s.key], now)
      // Выключили общий ИИ — сервер выключил и ответы в боте
      if ((s.key === REPORTS_KEY || s.key === 'bot-ai') && !now.on) {
        void client.invalidateQueries({ queryKey: ['bot-ai'] })
        void client.invalidateQueries({ queryKey: ['bot-nudge'] })
      }
    },
  })
  // От чего зависит: ответы в боте — от общего согласия, напоминания — от ответов в боте (тот же запрос, из кэша)
  const parent = 'needsReports' in s ? SWITCHES[0] : 'needsBot' in s ? SWITCHES[3] : null
  const reports = useQuery<Setting, ApiError>({
    queryKey: [parent?.key ?? REPORTS_KEY],
    queryFn: () => unwrap(api.GET(parent?.path ?? '/api/clinic/visit-report-ai')),
    enabled: parent != null,
  })
  const blocked = parent != null && reports.data != null && !reports.data.on && !setting.data?.on
  const now = setting.data
  return (
    <section className="card-block" aria-label={s.title}>
      <label className="check">
        <input type="checkbox" checked={Boolean(now?.on)} disabled={(!now?.available && !now?.on) || turn.isPending || blocked}
          onChange={(e) => turn.mutate(e.target.checked)} /> <strong>{s.title}</strong>
      </label>
      <p className="hint small">{s.hint}</p>
      {'warning' in s && <p className="notice tone-wait">⚠️ {s.warning}</p>}
      {now?.available && blocked && <p className="hint small">{parent?.key === 'bot-ai'
        ? 'Сначала включите «ИИ отвечает пациентам в боте».'
        : 'Сначала включите «ИИ пишет отчёты пациенту» — это общее согласие клиники на ИИ.'}</p>}
      {now && !now.available && <p className="hint small">{now.on
        ? 'ИИ на сервере сейчас не подключён — бот отвечает по шаблонам из данных клиники. Выключить можно.'
        : 'ИИ на сервере не подключён — включить пока нельзя. Тексты составляются по шаблонам.'}</p>}
      {(setting.error ?? turn.error) && <p className="error small" role="alert">{(setting.error ?? turn.error)!.message}</p>}
    </section>
  )
}
