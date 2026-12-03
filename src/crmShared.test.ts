// crm-shared.css — общая часть crm.css и ui-v2*.css для экранов пациента и главной (scripts/crm-shared.mjs).
// Поменяли правило в crm.css / ui-v2*.css или класс в коде пациента — файл надо пересобрать: npm run css:shared
import { readFileSync } from 'node:fs'
import { buildShared, OUTPUT, patientFiles } from '../scripts/crm-shared.mjs'

describe('crm-shared.css', () => {
  it('свежий: совпадает с тем, что собирает npm run css:shared', () => {
    const fresh = buildShared()
    expect(readFileSync(OUTPUT, 'utf8') === fresh, 'crm-shared.css устарел — запустите npm run css:shared').toBe(true)
  })

  it('берёт классы из экранов пациента и главной, но не из CRM', () => {
    const files = patientFiles()
    expect(files).toEqual(expect.arrayContaining(['src/patient/PatientApp.tsx', 'src/site/Home.tsx', 'src/layout/Loading.tsx']))
    expect(files).not.toContain('src/layout/Shell.tsx')
    expect(files).not.toContain('src/schedule/SchedulePage.tsx')
  })
})
