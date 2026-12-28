import { render, screen, within } from '@testing-library/react'

import { TISH_BOT } from '../lib/brand'
import { TelegramPerks } from './TelegramPerks'

const TITLE = 'Подключите Telegram — так удобнее'

afterEach(() => {
  delete window.Telegram
})

test('полный блок: настоящие выгоды бота, кнопка в бота клиники и честная строка «Бесплатно»', () => {
  render(<TelegramPerks lang="ru" href="https://t.me/tish_bot?start=c_abc123" />)
  const block = screen.getByRole('complementary', { name: TITLE })
  const rows = within(block).getAllByRole('listitem').map((li) => li.querySelector('strong')?.textContent)
  expect(rows).toEqual(['Напомним о приёме', 'Перенос и отмена в один тап', 'Время раньше — сразу вам', 'Вся семья — в одном приложении',
    'Клиника в одном чате', 'Бонусы и подарки клиники'])
  // Время напоминаний — как в боте: накануне в 19:00 и за 2 часа (PatientReminders, SoonReminders)
  expect(block).toHaveTextContent('накануне вечером и за 2 часа')
  // Бонусы включает клиника — не обещаем их всем
  expect(block).toHaveTextContent('если клиника их даёт')
  expect(within(block).getByRole('link', { name: 'Подключить Telegram' })).toHaveAttribute('href', 'https://t.me/tish_bot?start=c_abc123')
  expect(block).toHaveTextContent('Бесплатно · без пароля и SMS · новости клиники — только если захотите')
  // Как подключить — правда: бот после /start предлагает «Поделиться номером — подтянуть записи с сайта» (PatientPhoneLink)
  expect(block).toHaveTextContent('Откройте бота и нажмите «📱 Поделиться номером» — запись с сайта появится в Telegram, напоминания придут туда.')
})

test('без ссылки клиники — общий бот Tish; null — без кнопки (действие рядом своё)', () => {
  const { unmount } = render(<TelegramPerks lang="ru" />)
  expect(screen.getByRole('link', { name: 'Подключить Telegram' })).toHaveAttribute('href', TISH_BOT)
  unmount()
  render(<TelegramPerks lang="ru" href={null} />)
  expect(screen.getByRole('complementary', { name: TITLE })).toBeInTheDocument()
  expect(screen.queryByRole('link')).toBeNull()
  // Без кнопки в бота и «нажмите „Поделиться номером“» не к чему
  expect(screen.queryByText(/Поделиться номером/)).toBeNull()
})

test('компактный вид — одна строка и кнопка; по-кыргызски', () => {
  render(<TelegramPerks lang="ky" compact href="https://t.me/tish_bot?start=c_abc123" />)
  const block = screen.getByRole('complementary', { name: 'Telegram’га кошулуңуз — ыңгайлуураак' })
  expect(block).toHaveTextContent('Эскертебиз · бир басуу менен жылдыруу · бүт үй-бүлө — бир колдонмодо')
  expect(block).toHaveTextContent('Сайтта жазылдыңызбы? Ботто «📱 Номерди бөлүшүү» басыңыз — жазылуу Telegram’да пайда болот.')
  expect(within(block).queryByRole('listitem')).toBeNull()
  expect(within(block).getByRole('link', { name: 'Telegram’га кошулуу' })).toHaveAttribute('href', 'https://t.me/tish_bot?start=c_abc123')
})

test('внутри Telegram Mini App блока нет — человек уже в Telegram', () => {
  window.Telegram = { WebApp: { initData: 'query_id=1&hash=abc' } as never }
  const { container } = render(<TelegramPerks lang="ru" />)
  expect(container).toBeEmptyDOMElement()
})
