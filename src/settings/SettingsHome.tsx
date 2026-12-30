import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { useSettings } from '../api/settings'
import { Fold } from '../layout/Fold'
import { Loading } from '../layout/Loading'
import { plural } from '../lib/plural'
import { isAssistant } from '../lib/roles'
import '../team/shifts.css'
import { BonusesPrompt } from './BonusesPrompt'
import { ClinicHoursCard } from './ClinicHours'
import { SETTINGS_GROUPS, type SettingsItem } from './items'
import { SubHeader } from './SubHeader'
import '../switch.css'
import './settingsHome.css'

type Me = Schemas['BookingViewsMe']
type Auto = Schemas['AutoRemindersControllerAutoRemindersView']

const AUTO_KEY = ['auto-reminders']

const REVIEW_TEXT: Record<string, string> = { TWO_HOURS: 'через 2 часа после приёма', EVENING: 'вечером в 19:00', NEXT_DAY: 'на следующий день в 12:00' }

/** Перейти в пункт «Настроек» или «Клиники»: обычная ссылка-адрес, «Назад» браузера вернёт сюда. */
function href(path: string): string {
  return `#/${path}`
}

/**
 * «Настройки → Главное» (2026-11-30, владелец: «настройки — удобнее… для пользования должно быть просто»): первый экран
 * «Настроек» — только то, что нужно каждой клинике: часы работы, услуги и цены, напоминания пациентам (вкл/выкл и
 * когда) и сообщения пациентам — каждое строкой «что сейчас» и ссылкой на правку. Всё остальное — свёрнуто в
 * «Дополнительно». Новая клиника работает и без настройки: напоминания, оценка приёма и поздравления уже включены.
 */
export function SettingsHome({ me, onBack }: { me: Me; onBack: () => void }) {
  const admin = Boolean(me.admin)
  return (
    <div className="settings settings-home">
      <SubHeader title="Главное" onBack={onBack} />
      <p className="hint settings-home-intro">
        Tish работает и без настройки: напоминания, оценка приёма и поздравления уже включены. Здесь — то, что меняют чаще всего.
      </p>
      {/* Свой заголовок «Часы клиники» — у самой карточки (та же, что в «Клиника → Рабочее время») */}
      <section className="settings-group" aria-label="Часы работы">
        <ClinicHoursCard me={me} />
        <a className="settings-home-more" href={href('clinic/hours')}>График врачей, перерывы и выходные ›</a>
      </section>
      {!isAssistant(me) && <ServicesRow />}
      <AutoReminders admin={admin} />
      {admin && <Messages />}
      {/* «🎁 Бонусы как в супермаркете» — руководителю, пока бонусы выключены; один раз, «Не сейчас» скрывает */}
      {admin && <BonusesPrompt />}
      <More me={me} />
    </div>
  )
}

function ServicesRow() {
  const services = useQuery({ queryKey: ['service-types'], queryFn: () => unwrap(api.GET('/api/service-types')), staleTime: 5 * 60_000 })
  const count = (services.data ?? []).filter((s) => s.active).length
  return (
    <section className="settings-group" aria-label="Услуги и цены">
      <h2>Услуги и цены</h2>
      <a className="card-block settings-home-row" href={href('clinic/services')}>
        <span className="settings-home-row-text">
          <strong>Прайс клиники</strong>
          <span className="hint">{services.isPending ? 'Загружаем…' : count > 0 ? `${count} ${plural(count, 'услуга', 'услуги', 'услуг')} — цены, длительность, памятки` : 'Пока пусто — добавьте услуги'}</span>
        </span>
        <span className="settings-home-chev" aria-hidden="true">›</span>
      </a>
    </section>
  )
}

/**
 * «Напоминания пациентам» (V276 бэкенда): один переключатель и время накануне (и «ещё и за 2 дня», V344). Сохраняется сразу. Меняет руководитель,
 * остальным — как сейчас, словами.
 */
function AutoReminders({ admin }: { admin: boolean }) {
  const client = useQueryClient()
  const current = useQuery<Auto, ApiError>({ queryKey: AUTO_KEY, queryFn: () => unwrap(api.GET('/api/clinic/auto-reminders')) })
  const save = useMutation<Auto, ApiError, { enabled: boolean; hour?: number; prepTip?: boolean; aftercareTips?: boolean; twoDays?: boolean; anamnesis?: boolean; installmentReminders?: boolean }>({
    mutationFn: (body) => unwrap(api.PUT('/api/clinic/auto-reminders', { body })),
    onSuccess: (now) => client.setQueryData(AUTO_KEY, now),
  })
  const v = current.data
  const enabled = save.isPending ? save.variables.enabled : v?.enabled
  const hour = save.isPending && save.variables.hour != null ? save.variables.hour : v?.hour
  const prepTip = save.isPending && save.variables.prepTip != null ? save.variables.prepTip : v?.prepTip
  const aftercare = save.isPending && save.variables.aftercareTips != null ? save.variables.aftercareTips : v?.aftercareTips
  const twoDays = save.isPending && save.variables.twoDays != null ? save.variables.twoDays : v?.twoDays
  const anamnesis = save.isPending && save.variables.anamnesis != null ? save.variables.anamnesis : v?.anamnesis
  const installments = save.isPending && save.variables.installmentReminders != null ? save.variables.installmentReminders : v?.installmentReminders
  const time = (h: number, m = 0) => `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
  return (
    <section className="settings-group" aria-label="Напоминания пациентам">
      <h2>Напоминания пациентам</h2>
      <div className="card-block">
        {current.isPending ? <Loading /> : current.error ? <p className="error">{current.error.message}</p> : v && (
          <>
            <label className="toggle-row">
              <span className="toggle-row-text">
                <strong>Напоминать накануне приёма</strong>
                <span className="hint">Бот клиники сам пишет пациенту: «Приду» или «Нужно перенести». За 2 часа — короткое «Ждём вас».</span>
              </span>
              <input type="checkbox" role="switch" className="switch" checked={Boolean(enabled)} disabled={!admin || save.isPending}
                aria-label="Напоминать накануне приёма" onChange={(e) => save.mutate({ enabled: e.target.checked })} />
            </label>
            {enabled && (
              <div className="toggle-when">
                <span id="auto-when">Во сколько накануне</span>
                <div className="segments" role="group" aria-labelledby="auto-when">
                  {v.hours.map((h) => (
                    <button key={h} type="button" aria-pressed={hour === h} disabled={!admin || save.isPending}
                      onClick={() => save.mutate({ enabled: true, hour: h })}>{time(h)}</button>
                  ))}
                </div>
                {!v.hours.includes(v.hour) && <span className="hint small">Сейчас — в {time(v.hour, v.minute)}</span>}
              </div>
            )}
            {/* «Ещё и за 2 дня» (V344 бэкенда): дополнительное короткое напоминание в тот же час; по умолчанию выключено */}
            {enabled && (
              <label className="toggle-row">
                <span className="toggle-row-text">
                  <strong>Ещё и за 2 дня</strong>
                  <span className="hint">В то же время, за два дня до приёма — короткое «Напоминаем заранее» с кнопкой «Нужно перенести». Накануне напоминание придёт как обычно.</span>
                </span>
                <input type="checkbox" role="switch" className="switch" checked={Boolean(twoDays)} disabled={!admin || save.isPending}
                  aria-label="Ещё и за 2 дня" onChange={(e) => save.mutate({ enabled: true, twoDays: e.target.checked })} />
              </label>
            )}
            {/* Памятка первого визита (V293 бэкенда): строка к стандартному тексту, свой текст клиники не меняется */}
            <label className="toggle-row">
              <span className="toggle-row-text">
                <strong>Памятка перед первым визитом</strong>
                <span className="hint">Новому пациенту — строка «перед приёмом лучше поесть и почистить зубы; возьмите список лекарств», ребёнку — как его подготовить. Только в стандартном тексте.</span>
              </span>
              <input type="checkbox" role="switch" className="switch" checked={Boolean(prepTip)} disabled={!admin || save.isPending}
                aria-label="Памятка перед первым визитом" onChange={(e) => save.mutate({ enabled: Boolean(v.enabled), prepTip: e.target.checked })} />
            </label>
            {/* Советы после лечения (V298 бэкенда): отдельные сообщения, а не строка к напоминанию — работают и без него */}
            <label className="toggle-row">
              <span className="toggle-row-text">
                <strong>Советы по уходу после лечения</strong>
                <span className="hint">После удаления, имплантации, лечения каналов, брекетов или отбеливания бот пришлёт короткие стандартные советы: вечером в день приёма и на следующий день. Только пациентам в боте.</span>
              </span>
              <input type="checkbox" role="switch" className="switch" checked={Boolean(aftercare)} disabled={!admin || save.isPending}
                aria-label="Советы по уходу после лечения" onChange={(e) => save.mutate({ enabled: Boolean(v.enabled), aftercareTips: e.target.checked })} />
            </label>
            {/* «Анкета до визита» (V390 бэкенда): ссылка «Подписать дома» на анкету сама после подтверждения онлайн-записи */}
            <label className="toggle-row">
              <span className="toggle-row-text">
                <strong>Анкета до визита</strong>
                <span className="hint">После подтверждения онлайн-записи бот пришлёт пациенту ссылку на анкету о здоровье — он заполнит её дома, ответы будут в карточке. Кто уже заполнял её за последний год, получит один вопрос «Что-то изменилось в здоровье?» с кнопками «Нет» / «Да» — ответ будет в анкете.</span>
              </span>
              <input type="checkbox" role="switch" className="switch" checked={Boolean(anamnesis)} disabled={!admin || save.isPending}
                aria-label="Анкета до визита" onChange={(e) => save.mutate({ enabled: Boolean(v.enabled), anamnesis: e.target.checked })} />
            </label>
            {/* Платёж по рассрочке (V393, V450 бэкенда): накануне даты из графика и через 1, 3, 7 дней просрочки — только сумма и дата */}
            <label className="toggle-row">
              <span className="toggle-row-text">
                <strong>Напоминать о платеже по рассрочке</strong>
                <span className="hint">Накануне даты из графика платежей бот пишет пациенту сумму и дату — без услуг и диагнозов. Если платёж не отмечен, напомнит ещё через 1, 3 и 7 дней. Только пациентам в боте.</span>
              </span>
              <input type="checkbox" role="switch" className="switch" checked={Boolean(installments)} disabled={!admin || save.isPending}
                aria-label="Напоминать о платеже по рассрочке" onChange={(e) => save.mutate({ enabled: Boolean(v.enabled), installmentReminders: e.target.checked })} />
            </label>
            {!enabled && <p className="reminder-warning" role="status">Бот сам не напоминает — нажимайте «Напомнить» в карточке приёма.</p>}
            {!admin && <p className="hint small">Меняет руководитель клиники.</p>}
            {save.error && <p className="error" role="alert">{save.error.fieldErrors.hour ?? save.error.message}</p>}
            <a className="settings-home-more" href={href('settings/messages/reminder')}>Текст напоминания и чей номер в нём ›</a>
          </>
        )}
      </div>
    </section>
  )
}

/** «Сообщения пациентам»: каждое — строкой «что сейчас» и ссылкой на его экран. Только руководитель (их меняет он). */
function Messages() {
  const settings = useSettings()
  const review = useQuery({ queryKey: ['review-timing'], queryFn: () => unwrap(api.GET('/api/clinic/review-timing')) })
  const birthdays = useQuery({ queryKey: ['birthday-settings'], queryFn: () => unwrap(api.GET('/api/clinic/birthday-settings')) })
  const comeback = useQuery({ queryKey: ['comeback-auto'], queryFn: () => unwrap(api.GET('/api/clinic/comeback-auto')) })
  const s = settings.data
  const own = (custom: unknown) => (s ? (custom ? 'свой текст' : 'стандартный текст') : '…')
  const rows: [string, string, string][] = [
    ['Напоминание о приёме', own(s?.reminderTemplate || s?.reminderTemplateKy), 'settings/messages/reminder'],
    ['Напоминание о долге', `по кнопке «Напомнить» · ${own(s?.debtTemplate)}`, 'settings/messages/debt'],
    ['Оценка приёма', review.data?.timing ? `бот спросит ${REVIEW_TEXT[review.data.timing] ?? ''}` : '…', 'settings/messages/reviews'],
    ['Поздравление с днём рождения', birthdays.data ? (birthdays.data.autoGreet ? `включено, в ${String(birthdays.data.greetHour).padStart(2, '0')}:00` : 'выключено') : '…', 'settings/attract/birthdays'],
    ['Позвать снова автоматически', comeback.data?.settings ? (comeback.data.settings.enabled ? 'включено' : 'выключено — зовёте сами') : '…', 'settings/attract/comeback-auto'],
  ]
  return (
    <section className="settings-group" aria-label="Сообщения пациентам">
      <h2>Сообщения пациентам</h2>
      <ul className="card-block settings-home-list">
        {rows.map(([title, state, path]) => (
          <li key={path}>
            <a className="settings-home-row" href={href(path)}>
              <span className="settings-home-row-text"><strong>{title}</strong><span className="hint">{state}</span></span>
              <span className="settings-home-chev" aria-hidden="true">›</span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** Остальные пункты «Настроек» — свёрнуто: открывают редко. Каждый — с подсказкой, что внутри. */
function More({ me }: { me: Me }) {
  const groups = SETTINGS_GROUPS.map(([group, items]) => [group, items.filter((i) => i.key !== 'main' && !i.hidden && i.show(me))] as [string, SettingsItem[]])
    .filter(([, items]) => items.length > 0)
  if (!groups.length) return null
  return (
    <Fold title="Дополнительно" meta={`${groups.reduce((n, [, items]) => n + items.length, 0)} разделов`} label="Дополнительно">
      {groups.map(([group, items]) => (
        <div key={group} className="settings-home-more-group">
          {group && <h3>{group}</h3>}
          <ul className="settings-home-list">
            {items.map((i) => (
              <li key={i.key}>
                <a className="settings-home-row" href={href(`settings/${i.key}`)}>
                  <span className="settings-home-row-text"><strong>{i.title}</strong><span className="hint">{i.hint}</span></span>
                  <span className="settings-home-chev" aria-hidden="true">›</span>
                </a>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </Fold>
  )
}
