import { linkHash, readDeepLink } from '../lib/deepLink'
import { bonusQrLink } from '../patient/bonusQr'

/** QR карты бонусов (бэкенд V307): ссылка с токеном открывает «Пациентов»; кривой токен — не ссылка. Данные вымышленные. */
test('?bonus=<токен> — раздел «Пациенты», токен только допустимого вида', () => {
  const link = bonusQrLink('https://tish.example', 'AbCdEfGhIjKlMnOpQrStUvWx')
  expect(link).toBe('https://tish.example/?bonus=AbCdEfGhIjKlMnOpQrStUvWx')
  const found = readDeepLink(new URL(link).search)
  expect(found).toEqual({ page: 'patients', bonusToken: 'AbCdEfGhIjKlMnOpQrStUvWx' })
  expect(linkHash(found!)).toBe('patients')
  expect(readDeepLink('?bonus=996700112233')).toBeNull()
  expect(readDeepLink("?bonus=' or 1=1 --")).toBeNull()
})
