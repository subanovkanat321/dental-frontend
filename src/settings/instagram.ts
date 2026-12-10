/**
 * «Instagram: Директ и ссылка» (InstagramPage): готовые тексты для приложения Instagram — приветствие в Директ, частые вопросы,
 * строка в шапку профиля. Без API Instagram: клиника сама вставляет их в «Инструменты для бизнеса». Всё ведёт на запись
 * по ссылке с меткой ?from=instagram (канал INSTAGRAM, «Пациенты от Tish» → «📱 Instagram»). Данных пациентов здесь нет,
 * медицинских советов тексты не дают — только запись, цены на странице, адрес.
 */
import type { Schemas } from '../api/client'
import { channelLink } from '../lib/channels'

type Clinic = Schemas['ClinicView']

export type InstagramTexts = {
  link: string
  greeting: string
  bio: string
  faq: { q: string; a: string }[]
}

/** Ссылка записи для Instagram: страница клиники сразу с окном записи (#book), метка — как у «Ссылок для записи». */
export const instagramLink = (origin: string, code: string) => `${channelLink(origin, code, 'instagram')}#book`

const time = (t?: string) => t?.slice(0, 5).replace(/^0/, '')

/** Шапка профиля Instagram — до 150 знаков: название, адрес (если влезает) и куда нажать. */
const BIO_MAX = 150

export function instagramTexts(origin: string, code: string, clinic: Clinic | undefined): InstagramTexts {
  const link = instagramLink(origin, code)
  const name = clinic?.brandName?.trim() || clinic?.name?.trim() || 'наша клиника'
  const address = [clinic?.city?.trim(), clinic?.address?.trim()].filter(Boolean).join(', ')
  const phone = clinic?.phones?.find((p) => p.trim())
  const hours = clinic?.workStart && clinic.workEnd ? `Работаем с ${time(clinic.workStart)} до ${time(clinic.workEnd)}.` : ''

  const greeting = `Здравствуйте! Это ${name}. Спасибо, что написали!\n\nЗаписаться можно сразу онлайн — выберите услугу, врача и удобное время: ${link}\n\nНа вопросы ответим в ближайшее время.`

  const where = address
    ? `Наш адрес: ${address}.${clinic?.mapUrl ? ` Карта: ${clinic.mapUrl}` : ''}${hours ? `\n${hours}` : ''}\nЗаписаться онлайн: ${link}`
    : `Адрес и карта — на нашей странице: ${link}${hours ? `\n${hours}` : ''}`
  const faq = [
    { q: 'Сколько стоит?', a: `Цены на все услуги — на нашей странице: ${link}\nТочную стоимость лечения врач назовёт после осмотра.` },
    { q: 'Есть свободное время?', a: `Свободное время на ближайшие дни видно онлайн — выберите удобное и запишитесь за минуту: ${link}` },
    { q: 'Где вы находитесь?', a: where },
    { q: 'Записаться', a: `Записаться онлайн: ${link}\nВыберите услугу, врача и время — запись сразу придёт к нам.${phone ? ` Удобнее по телефону — ${phone}.` : ''}` },
  ]

  const tail = 'Запись онлайн — по ссылке ниже'
  const withAddress = `${name}${address ? ` · ${address}` : ''}\n${tail}`
  const bio = withAddress.length <= BIO_MAX ? withAddress : `${name}\n${tail}`.slice(0, BIO_MAX)

  return { link, greeting, bio, faq }
}
