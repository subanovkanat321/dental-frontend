import { tishWhatsapp } from './brand'
import { clinicWaLink } from './clinicSite'
import { waLink } from './phone'

/** Ссылки WhatsApp собирает один помощник (lib/phone.ts → waLink): номер — цифрами, текст — закодирован. */
test('waLink: номер без текста и с текстом — текст закодирован целиком', () => {
  expect(waLink('996555123456')).toBe('https://wa.me/996555123456')
  expect(waLink('996555123456', '')).toBe('https://wa.me/996555123456')
  expect(waLink('996555123456', 'Здравствуйте! Пишу с tish.kg. Хочу записаться: 16 & 26?'))
    .toBe(`https://wa.me/996555123456?text=${encodeURIComponent('Здравствуйте! Пишу с tish.kg. Хочу записаться: 16 & 26?')}`)
})

test('сайт клиники и Tish собирают ссылку тем же помощником', () => {
  expect(clinicWaLink('996700000999', 'Улыбка Тест')).toBe(waLink('996700000999', 'Здравствуйте, Улыбка Тест! Пишу с tish.kg. Хочу записаться на приём'))
  expect(clinicWaLink(null, 'Улыбка Тест')).toBeNull()
  expect(tishWhatsapp('Привет', '996770444555')).toBe(waLink('996770444555', 'Привет'))
})
