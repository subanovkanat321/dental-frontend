import { useMutation } from '@tanstack/react-query'
import { useEffect, useState } from 'react'

import { api, ApiError, patientTelegramMoveStatus, unwrap, type Schemas } from '../api/client'
import { Spinner } from '../layout/Loading'
import { copyText } from '../lib/clipboard'
import { useQr } from '../lib/qr'
import { QrSvg } from '../lib/QrSvg'
import { inTelegram } from '../lib/telegram'
import type { Lang } from './i18n'
import './moveTelegram.css'

const POLL_MS = 2000

const RU = {
  open: 'Сменить Telegram',
  title: 'Сменить Telegram',
  what: 'Карточки во всех клиниках, записи, дети и напоминания переедут в новый Telegram. В этом кабинет закроется.',
  steps: ['Откройте ссылку в новом Telegram: наведите на код камеру телефона, где он открыт, или скопируйте ссылку и отправьте её себе туда.',
    'В боте нажмите «✅ Да, перенести».'],
  qr: 'QR-код: откройте камерой телефона с новым Telegram',
  copy: 'Скопировать ссылку',
  copied: 'Скопировано — отправьте себе в новый Telegram',
  copyFailed: 'Не получилось скопировать — нажмите на ссылку и удерживайте',
  waiting: 'Ждём ответа в новом Telegram. Ссылка действует 15 минут, никому её не пересылайте.',
  cancel: 'Отмена',
  done: '✅ Готово! Кабинет теперь в новом Telegram — откройте Tish там.',
  empty: 'Карточки пациента ещё нет — просто откройте Tish в новом Telegram.',
  expired: 'Ссылка устарела — нажмите ещё раз.',
  cancelled: 'В новом Telegram нажали «Нет» — ничего не изменилось.',
  taken: 'У нового Telegram уже есть карточка в вашей клинике. Попросите клинику объединить карточки.',
  failed: 'Не получилось — попробуйте ещё раз.',
}

const KY: typeof RU = {
  open: 'Telegramды алмаштыруу',
  title: 'Telegramды алмаштыруу',
  what: 'Бардык клиникадагы карточкалар, жазылуулар, балдар жана эскертмелер жаңы Telegramга көчөт. Бул жерде кабинет жабылат.',
  steps: ['Шилтемени жаңы Telegramда ачыңыз: ал ачылган телефондун камерасын кодго кармаңыз же шилтемени көчүрүп, өзүңүзгө ошол жакка жөнөтүңүз.',
    'Ботто «✅ Ооба, көчүрүү» дегенди басыңыз.'],
  qr: 'QR-код: жаңы Telegram ачылган телефондун камерасы менен ачыңыз',
  copy: 'Шилтемени көчүрүү',
  copied: 'Көчүрүлдү — жаңы Telegramга өзүңүзгө жөнөтүңүз',
  copyFailed: 'Көчүрүлгөн жок — шилтемени басып, кармап туруңуз',
  waiting: 'Жаңы Telegramдан жооп күтүп жатабыз. Шилтеме 15 мүнөт иштейт, аны эч кимге жөнөтпөңүз.',
  cancel: 'Жок, калсын',
  done: '✅ Даяр! Кабинет эми жаңы Telegramда — Tishти ошол жерден ачыңыз.',
  empty: 'Бейтаптын карточкасы азырынча жок — Tishти жаңы Telegramда ачып коюңуз.',
  expired: 'Шилтеменин мөөнөтү бүттү — кайра басыңыз.',
  cancelled: 'Жаңы Telegramда «Жок» басылды — эч нерсе өзгөргөн жок.',
  taken: 'Жаңы Telegramда ушул эле клиникада карточка бар. Клиникадан карточкаларды бириктирүүнү сураныңыз.',
  failed: 'Болбой калды — кайра аракет кылыңыз.',
}

/**
 * «Сменить Telegram» в «Профиле» пациента: одноразовая ссылка в бота, её открывают в НОВОМ аккаунте. QR-код — на любом экране:
 * чаще всего меняют Telegram вместе с телефоном, и новый телефон снимает код со старого. Итог спрашиваем по номеру ссылки: вход
 * старого Telegram к этому моменту уже погашен.
 */
export function MoveTelegram({ lang }: { lang: Lang }) {
  const t = lang === 'ky' ? KY : RU
  const [problem, setProblem] = useState('')
  const [done, setDone] = useState(false)
  const start = useMutation<Schemas['PatientTelegramMoveControllerStarted'], ApiError>({
    mutationFn: () => unwrap(api.POST('/api/patient/telegram-move')),
    onMutate: () => setProblem(''),
    onError: (e) => setProblem(e.code === 'telegram-move-empty' ? t.empty : t.failed),
  })
  const nonce = start.data?.nonce
  const { reset } = start
  useEffect(() => {
    if (!nonce || done) return
    let alive = true
    let timer = 0
    const poll = async () => {
      const s = await patientTelegramMoveStatus(nonce).catch(() => null)
      if (!alive) return
      if (s && s.state !== 'WAITING') {
        if (s.state === 'MOVED') setDone(true)
        else {
          setProblem(s.state === 'EXPIRED' ? t.expired : s.state === 'CANCELLED' ? t.cancelled : s.reason === 'taken' ? t.taken : t.failed)
          reset()
        }
        return
      }
      timer = window.setTimeout(() => void poll(), POLL_MS)
    }
    timer = window.setTimeout(() => void poll(), POLL_MS)
    return () => { alive = false; window.clearTimeout(timer) }
  }, [nonce, done, reset, t])

  if (done) return <p className="move-telegram-done" role="status">{t.done}</p>
  if (!start.data) {
    return (
      <div className="move-telegram">
        <button type="button" className="btn" disabled={start.isPending} onClick={() => start.mutate()}>{start.isPending && <Spinner />}{t.open}</button>
        {problem && <p className="error" role="alert">{problem}</p>}
      </div>
    )
  }
  return <Waiting key={start.data.link} link={start.data.link} t={t} onCancel={reset} />
}

function Waiting({ link, t, onCancel }: { link: string; t: typeof RU; onCancel: () => void }) {
  const qr = useQr(link)
  const [copied, setCopied] = useState('')
  return (
    <div className="move-telegram is-open" role="group" aria-label={t.title}>
      <strong>{t.title}</strong>
      <p className="pa-hint">{t.what}</p>
      <ol>{t.steps.map((s) => <li key={s}>{s}</li>)}</ol>
      {qr !== 'error' && <div className="move-telegram-qr">{qr ? <QrSvg qr={qr} label={t.qr} /> : <Spinner />}</div>}
      <a className="move-telegram-link" href={link} target="_blank" rel="noopener noreferrer" onClick={inTelegram(link)}>{link}</a>
      <div className="pa-actions">
        <button type="button" className="btn primary" onClick={() => void copyText(link).then((ok) => setCopied(ok ? t.copied : t.copyFailed))}>{t.copy}</button>
        <button type="button" className="btn" onClick={onCancel}>{t.cancel}</button>
      </div>
      <p className="pa-hint" role="status">{copied || t.waiting}</p>
    </div>
  )
}
