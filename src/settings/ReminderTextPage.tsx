import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { useSettings } from '../api/settings'
import { SaveBar } from '../layout/SaveBar'
import { applyTemplate, templateProblems, usesVariable, VARIABLES, type Variable } from '../lib/reminderTemplate'
import { appointmentPhone, forAppointment, reminderText, repeatReminderText, soonText, stampAt, type ReminderSettings } from '../lib/texts'
import { addDays, todayIn } from '../lib/time'
import { useDirty } from '../lib/unsaved'
import { SubHeader } from './SubHeader'
import { TemplateEditor } from './TemplateEditor'
import './reminder.css'
import { Loading } from '../layout/Loading'

type Me = Schemas['BookingViewsMe']
type Settings = Schemas['SettingsControllerSettings']
type Lang = 'ru' | 'ky'

/** Первая строка стандартного напоминания — reminder.text бэкенда (messages*.properties), «Нажмите кнопку ниже…» — {кнопки}. */
const STANDARD_TEXT: Record<Lang, string> = {
  ru: 'Здравствуйте, {имя}! 👋 Напоминаем: {когда} приём у стоматолога 🦷 {кнопки}',
  ky: 'Саламатсызбы, {имя}! 👋 Эскертебиз: {когда} тиш дарыгеринин кабыл алуусу 🦷 {кнопки}',
}

/** {кнопки} в боте — reminder.buttons бэкенда: кнопки под сообщением. В WhatsApp — пусто (там «Ответьте 1 — приду…»). */
const BUTTONS_HINT: Record<Lang, string> = {
  ru: 'Нажмите кнопку ниже: «Приду» или «Нужно перенести».',
  ky: 'Төмөндөгү баскычты басыңыз: «Келем» же «Жылдыруу керек».',
}

const BUTTONS: Record<Lang, [string, string]> = { ru: ['👍 Приду', '🔄 Нужно перенести'], ky: ['👍 Келем', '🔄 Жылдыруу керек'] }

const ADDRESS: Record<Lang, string> = { ru: '📍 Адрес: ', ky: '📍 Дарек: ' }

/**
 * Полное стандартное напоминание бота, записанное переменными (2026-12-18, владелец: «дайте полное сообщение — чуть
 * поправят, а не дописывать»): с него начинается редактор. Бот собирает стандартный так (PatientReminders.reminderText):
 * reminder.text, строка «📍 Адрес», подпись клиники (ClinicLinks.signature). Подпись — {клиника}, только если она и есть
 * название клиники; иначе (подписи нет или у клиники №1 своя CLINIC_SIGNATURE) строку не пишем — бот допишет подпись сам,
 * раз в тексте нет {клиника}. Без адреса строка «📍 Адрес: {адрес}» пропадает целиком (ReminderTemplate.apply).
 * Совпадает с ним — сохраняем пусто (null): бот шлёт свой стандартный (с памяткой первого визита и строкой для
 * представителя ребёнка), а смена адреса и подписи в «О клинике» сразу видна в тексте.
 */
function standardTemplate(lang: Lang, s: ReminderSettings): string {
  const signature = s.clinicSignature?.trim()
  const named = Boolean(signature) && signature === s.clinicName?.trim()
  return [STANDARD_TEXT[lang], `${ADDRESS[lang]}{адрес}`, ...(named ? ['{клиника}'] : [])].join('\n')
}

/** Для сравнения со стандартным: без лишних пробелов по краям строк и пустых строк. */
function normalize(text: string): string {
  return text.replace(/\r\n/g, '\n').split('\n').map((l) => l.replace(/[ \t]+/g, ' ').trim()).filter(Boolean).join('\n')
}

const NAMES = VARIABLES.map(([name]) => name)

/** Вымышленный пациент предпросмотра: завтра в 10:00 по Бишкеку. */
const SAMPLE = { name: 'Айгуль', service: 'Осмотр и консультация' }
const sampleAt = () => `${addDays(todayIn(), 1)}T04:00:00Z`

/**
 * Свой шаблон из поля: пусто или полный стандартный — null (стандартный текст). Кыргызский стандартный при своём русском
 * сохраняем как есть: иначе (null) кыргызоязычным ушёл бы русский текст клиники, а в поле — кыргызский.
 */
function own(lang: Lang, text: string, standard: string, ownRu: string | null = null): string | null {
  const t = text.trim()
  if (!t) return null
  return normalize(t) === normalize(standard) && (lang === 'ru' || ownRu == null) ? null : t
}

/**
 * Что пришлёт бот (как PatientReminders.reminderText бэкенда): свой ky → он; нет — свой русский
 * (и «Адрес» по-русски); нет и его — стандартный. Адрес строкой — если нет {адрес}, подпись — если
 * нет {клиника}. {бот} в боте пустой.
 */
function botPreview(lang: Lang, ru: string | null, ky: string | null, s: ReminderSettings, doctor: string): string {
  const useKy = lang === 'ky' && ky != null
  const own = useKy ? ky : ru
  const textLang: Lang = own != null && !useKy ? 'ru' : lang
  // Стандартный — тот же полный шаблон, что в поле: адрес и подпись в нём уже есть, второй раз не дописываются
  const template = own ?? standardTemplate(lang, s)
  const values: Partial<Record<Variable, string | null | undefined>> = {
    имя: SAMPLE.name, когда: stampAt(sampleAt()), врач: doctor, услуга: SAMPLE.service,
    клиника: s.clinicName, адрес: s.clinicAddress, телефон: s.clinicPhone, кнопки: BUTTONS_HINT[textLang], бот: '',
  }
  let text = applyTemplate(template, values)
  if (s.clinicAddress && !usesVariable(template, 'адрес')) text += `\n${ADDRESS[textLang]}${s.clinicAddress}`
  if (s.clinicSignature && !usesVariable(template, 'клиника')) text += `\n${s.clinicSignature}`
  return text
}

/**
 * «Настройки» → «Сообщения пациентам» → «Напоминание о приёме» (только админ): свой текст напоминания о приёме — для бота и
 * WhatsApp/SMS из карточки приёма. Переменные — кнопками в позицию курсора, предпросмотр на
 * вымышленном пациенте, ru и ky.
 */
export function ReminderTextPage({ me, onBack }: { me: Me; onBack: () => void }) {
  const settings = useSettings()
  return (
    <section className="schedule-main">
      <SubHeader title="Напоминание о приёме" onBack={onBack} />
      {settings.isPending ? <Loading />
        : settings.error ? <p className="error">{settings.error.message}</p>
          : <Editor me={me} settings={settings.data} />}
    </section>
  )
}

function Editor({ me, settings }: { me: Me; settings: Settings }) {
  const client = useQueryClient()
  const [lang, setLang] = useState<Lang>('ru')
  const standard: Record<Lang, string> = { ru: standardTemplate('ru', settings), ky: standardTemplate('ky', settings) }
  // Поле сразу с полным стандартным текстом. Кыргызский пустой, если у клиники свой русский без кыргызского: так
  // кыргызоязычным и уходит её русский текст
  const [texts, setTexts] = useState<Record<Lang, string>>({
    ru: settings.reminderTemplate ?? standard.ru,
    ky: settings.reminderTemplateKy ?? (settings.reminderTemplate ? '' : standard.ky),
  })
  const ru = own('ru', texts.ru, standard.ru)
  const ky = own('ky', texts.ky, standard.ky, ru)
  const { dirty, commit } = useDirty({ ru, ky })
  const save = useMutation<Schemas['ClinicServiceReminderTemplates'], ApiError>({
    mutationFn: () => unwrap(api.PUT('/api/clinic/reminder-template', { body: { reminderTemplate: ru ?? undefined, reminderTemplateKy: ky ?? undefined } })),
    onSuccess: (saved) => {
      commit()
      client.setQueryData<Settings>(['settings'], (old) => old && ({ ...old, reminderTemplate: saved.ru, reminderTemplateKy: saved.ky }))
    },
  })
  const text = texts[lang]
  const change = (value: string) => {
    save.reset()
    setTexts((t) => ({ ...t, [lang]: value }))
  }
  const active = (me.doctors ?? []).filter((d) => d.active !== false)
  // Предпросмотр «номер врача» — на враче, который указал «Телефон для пациентов» (если такой есть)
  const sample = (settings.reminderContact === 'DOCTOR' ? active.find((d) => settings.doctorPhones?.[String(d.id)]) : null) ?? active[0]
  const doctor = sample?.fullName ?? 'Айгерим Садыкова'
  const preview = forAppointment(settings, sample?.id)
  // Неизвестная переменная или незакрытая скобка в любом из двух текстов: сервер всё равно не сохранит (422)
  const invalid = templateProblems(texts.ru, NAMES).invalid || templateProblems(texts.ky, NAMES).invalid
  const serverError = save.error && (save.error.fieldErrors.reminderTemplate ?? save.error.fieldErrors.reminderTemplateKy ?? save.error.message)
  const tomorrow10 = sampleAt()
  const whatsapp = reminderText({ startAt: tomorrow10, serviceName: SAMPLE.service, patient: { fullName: SAMPLE.name, telegram: false } },
    { ...preview, reminderTemplate: ru ?? undefined }, doctor)
  const values: Record<string, string | null | undefined> = {
    имя: SAMPLE.name, когда: stampAt(tomorrow10), врач: doctor, услуга: SAMPLE.service,
    клиника: preview.clinicName, адрес: preview.clinicAddress, телефон: preview.clinicPhone, кнопки: BUTTONS_HINT[lang], бот: 't.me/…',
  }

  return (
    <form className="form reminder-text" aria-label="Текст напоминания" onSubmit={(e) => { e.preventDefault(); save.mutate() }}>
      <section className="card-block">
        <p className="hint">
          Пациент получает его накануне приёма от бота клиники (когда — «Настройки → Главное → Напоминания пациентам») и по кнопке
          «Напомнить» в карточке приёма — в Telegram или WhatsApp. В поле — полный текст, который уходит сейчас: поправьте, что
          нужно. Кнопки «Приду» и «Нужно перенести» бот покажет под сообщением; {'{кнопки}'} — подсказка про них, в WhatsApp
          вместо неё строка «Ответьте 1 — приду, 2 — перенести» и телефон.
        </p>
        <div className="segments" role="group" aria-label="Язык текста">
          <button type="button" aria-pressed={lang === 'ru'} onClick={() => setLang('ru')}>Русский</button>
          <button type="button" aria-pressed={lang === 'ky'} onClick={() => setLang('ky')}>Кыргызский</button>
        </div>
        <TemplateEditor key={lang} label={lang === 'ru' ? 'Текст по-русски' : 'Текст по-кыргызски'} value={text} onChange={change}
          standard={standard[lang]}
          placeholder={lang === 'ky' && ru ? 'Пусто — уйдёт русский текст клиники' : standard[lang]}
          variables={VARIABLES} sample={values}
          required={[{ name: 'когда', warning: 'Нет «＋ когда» — пациент не узнает, когда приём.' }]}
          preview={(
            <div className="reminder-previews">
              <figure className="reminder-preview" aria-label="Telegram">
                <figcaption>Telegram</figcaption>
                <p className="reminder-bubble">{botPreview(lang, ru, ky, preview, doctor)}</p>
                <div className="reminder-buttons" aria-hidden="true">
                  {BUTTONS[lang].map((b) => <span key={b}>{b}</span>)}
                  {settings.clinicInstagram && <span className="is-wide">📷 Instagram: @{settings.clinicInstagram.split('/').pop()}</span>}
                </div>
              </figure>
              <figure className="reminder-preview" aria-label="WhatsApp">
                <figcaption>WhatsApp</figcaption>
                <p className="reminder-bubble">{whatsapp}</p>
                {lang === 'ky' && <p className="hint">В WhatsApp уходит русский текст: язык пациента CRM не знает.</p>}
              </figure>
            </div>
          )} />
        {lang === 'ky' && !text.trim() && (
          <p className="hint">{ru ? 'Кыргызоязычным пациентам уйдёт русский текст клиники.' : 'Кыргызоязычным пациентам уйдёт стандартный текст на кыргызском.'}</p>
        )}
      </section>
      <ReminderContact settings={settings} doctors={active} sample={sample} />
      <section className="card-block" aria-label="Другие сообщения о приёме">
        <h2>Другие сообщения о приёме</h2>
        <p className="hint">Их клиника не меняет — показаны по-русски на том же вымышленном пациенте.</p>
        <div className="reminder-previews">
          <figure className="reminder-preview" aria-label="Повторное напоминание">
            <figcaption>Повторное напоминание — если нажать «Напомнить» ещё раз</figcaption>
            <p className="reminder-bubble">{repeatReminderText({ startAt: tomorrow10, patient: { fullName: SAMPLE.name, telegram: true } }, settings, doctor)}</p>
          </figure>
          <figure className="reminder-preview" aria-label="За 2 часа до приёма">
            <figcaption>За 2 часа до приёма — в Telegram</figcaption>
            <p className="reminder-bubble">{soonText(`${todayIn()}T04:00:00Z`, preview)}</p>
          </figure>
        </div>
      </section>
      <SaveBar dirty={dirty} saving={save.isPending} saved={save.isSuccess} savedText="Текст напоминания сохранён"
        disabled={invalid} error={serverError} />
    </form>
  )
}

type Doctor = NonNullable<Me['doctors']>[number]
type Contact = Settings['reminderContact']

const CONTACTS: [Contact, string, string][] = [
  ['CLINIC', 'Номер клиники', 'телефоны из «О клинике» — как было всегда.'],
  ['DOCTOR', 'Номер врача приёма', 'его «Телефон для пациентов»; врач номер не указал — уйдёт номер клиники.'],
]

/**
 * «Номер в напоминаниях» (V252 бэкенда): чей телефон получает пациент в сообщениях о своём приёме — напоминание и
 * {телефон}, «Нужно перенести», «⏰ Ждём вас», «Запись подтверждена», WhatsApp-напоминание из CRM. Сохраняется сразу,
 * как «Оценка приёма»; сервер разрешает только руководителю. Ниже — какой номер уйдёт и у кого из врачей номера нет.
 */
function ReminderContact({ settings, doctors, sample }: { settings: Settings; doctors: Doctor[]; sample?: Doctor }) {
  const client = useQueryClient()
  const change = useMutation<Schemas['ClinicControllerReminderContactRequest'], ApiError, Contact>({
    mutationFn: (reminderContact) => unwrap(api.PUT('/api/clinic/reminder-contact', { body: { reminderContact } })),
    onSuccess: (saved) => client.setQueryData<Settings>(['settings'], (old) => old && ({ ...old, reminderContact: saved.reminderContact ?? old.reminderContact })),
  })
  const value = change.isPending ? change.variables : settings.reminderContact
  const phones = settings.doctorPhones ?? {}
  const shown = appointmentPhone({ ...settings, reminderContact: value }, sample?.id)
  const without = doctors.filter((d) => !phones[String(d.id)]).map((d) => d.fullName)
  return (
    <section className="card-block form" aria-label="Номер в напоминаниях">
      <fieldset>
        <legend>Номер в напоминаниях</legend>
        {CONTACTS.map(([contact, title, hint]) => (
          <label key={contact} className="check">
            <input type="radio" name="reminder-contact" value={contact} checked={value === contact} disabled={change.isPending}
              onChange={() => change.mutate(contact)} />
            <span><strong>{title}</strong><span className="hint"> — {hint}</span></span>
          </label>
        ))}
      </fieldset>
      <p className="reminder-phone" role="status">
        {shown.phone
          ? <>В напоминание уйдёт: <strong className="num">{shown.phone}</strong> — {shown.doctor ? `номер врача ${sample?.fullName ?? ''}` : 'номер клиники'}.</>
          : 'Номера нет: заполните телефоны в «О клинике».'}
      </p>
      {value === 'DOCTOR' && without.length > 0 && (
        <p className="hint small">
          Без «Телефона для пациентов»: {without.join(', ')} — их пациентам уйдёт номер клиники. Номер врач указывает в «Моём
          профиле» → «Для пациентов», руководитель — в карточке врача в «Персонале».
        </p>
      )}
      <details className="hint small">
        <summary>Где ещё уходит номер врача</summary>
        Номер врача уходит только в сообщениях о его приёме и его работе: напоминание ({'{телефон}'}), ответ на «Нужно
        перенести», «⏰ Ждём вас», «Запись подтверждена», напоминание о долге (если весь долг — за приёмы этого врача),
        памятка после процедуры («Телефон врача»), квитанция, план лечения и приглашение вернуться. Помощь бота,
        «Позвонить в клинику» и поздравления — всегда с номером клиники.
      </details>
      {change.error && <p className="error" role="alert">{change.error.fieldErrors.reminderContact ?? change.error.message}</p>}
    </section>
  )
}
