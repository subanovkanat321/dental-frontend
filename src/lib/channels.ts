import type { Schemas } from '../api/client'

export type Channel = Schemas['TishReportControllerChannelRow']['channel']

/** Каналы Tish (бэкенд, `BookingChannel`, V232) — как их видит руководитель в «Пациентах от Tish». */
export const CHANNEL_LABELS: Record<Channel, string> = {
  BOT: '🤖 Чат бота',
  MINI_APP: '📲 Mini App в Telegram',
  SITE: '🌐 Сайт клиники',
  INSTAGRAM: '📱 Instagram',
  TWOGIS: '🗺 2ГИС',
  GMAPS: '📍 Google Карты',
  WHATSAPP: '💬 WhatsApp-статус',
  REELS: '🎬 Рилсы',
  QR: '🔳 QR на ресепшн',
  REFERRAL: '🤝 Приведи друга',
  RECALL: '🔁 Возврат пациентов',
  SECOND_OPINION: '💬 Запрос города',
  WIDGET: '🧩 С вашего сайта',
  DOCTOR: '👩‍⚕️ По ссылке врача',
  WA_CHAT: '💬 Чат WhatsApp',
  AI: '✨ ChatGPT и Claude',
  TISH: '🦷 Сайт tish.kg',
}

const ORIGINS: Partial<Record<Channel, string>> = {
  TISH: 'с tish.kg', INSTAGRAM: 'из Instagram', TWOGIS: 'из 2ГИС', GMAPS: 'из Google Карт', WHATSAPP: 'из WhatsApp-статуса', REELS: 'из рилса',
  QR: 'по QR', DOCTOR: 'по ссылке врача', WIDGET: 'с вашего сайта', SECOND_OPINION: 'из запроса города', REFERRAL: 'от друга', AI: 'из ChatGPT или Claude',
}

/**
 * Откуда пациент нашёл клинику — словами для заявки и карточки приёма: «с tish.kg», «из Instagram» (владелец, 2026-12-31:
 * «нужно откуда пришёл»). Бот, приложение и страница клиники сами по себе ничего не говорят — null, как раньше.
 */
export const originText = (channel?: Channel | null): string | null => (channel && ORIGINS[channel]) ?? null

/**
 * Ссылки записи с меткой канала: `/c/<код>?from=<метка>`. Метки — те же, что понимает сервер
 * (`BookingChannel.slug`); страница клиники передаст метку и в бота (start=c_<код>_<метка>), и в форму записи.
 */
export const LINK_CHANNELS: { channel: Channel; slug: string; title: string; where: string }[] = [
  { channel: 'INSTAGRAM', slug: 'instagram', title: 'Instagram', where: 'Шапка профиля → «Изменить профиль» → «Ссылки»' },
  { channel: 'TWOGIS', slug: '2gis', title: '2ГИС', where: 'Кабинет 2ГИС → «Кнопки» → «Запись онлайн» (или поле «Сайт»)' },
  { channel: 'GMAPS', slug: 'gmaps', title: 'Google Карты', where: 'Google Профиль компании → «Запись» → ссылка для записи' },
  { channel: 'WHATSAPP', slug: 'whatsapp', title: 'WhatsApp-статус', where: 'Статус или описание профиля WhatsApp Business' },
  { channel: 'REELS', slug: 'reels', title: 'Рилсы', where: 'Подпись к рилсу или ссылка в истории' },
  { channel: 'QR', slug: 'qr', title: 'QR на ресепшн', where: 'Распечатайте QR и поставьте у стойки — запишутся на следующий визит' },
]

/** Ссылка записи клиники с меткой канала. */
export const channelLink = (origin: string, clinicCode: string, slug: string) => `${origin}/c/${clinicCode}?from=${slug}`

/**
 * Личная ссылка врача «Моя ссылка для записи»: его страница /c/<код>/d/<id> с меткой ?from=doctor (канал DOCTOR, V320
 * бэкенда). Запись с этой страницы — только к нему; id врача — тот же, что уже в адресе страницы врача.
 */
export const doctorLink = (origin: string, clinicCode: string, doctorId: number) => `${origin}/c/${clinicCode}/d/${doctorId}?from=doctor`
