import { forecastRows } from './forecastRows'

const tariffs = [{ name: 'Кабинет', monthSom: 990, maxDoctors: 1 }, { name: 'Клиника', monthSom: 2490, maxDoctors: 5 }, { name: 'Большая', monthSom: 3990, maxDoctors: null }]
const clinic = (clinicId: number, doctors: number) => ({ clinicId, name: `К${clinicId}`, doctors, visits: 1, filesBytes: 0 })

test('тариф — по числу врачей, скидка округляется до сома, расход ИИ — своей клиники', () => {
  const rows = forecastRows([clinic(1, 0), clinic(2, 5), clinic(3, 6)], tariffs, 25, new Map([[2, 40]]))
  expect(rows.map((r) => [r.tariff, r.priceSom, r.aiSom])).toEqual([['Кабинет', 743, 0], ['Клиника', 1868, 40], ['Большая', 2993, 0]])
})
