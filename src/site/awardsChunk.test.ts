/// <reference types="node" />
import { readFileSync } from 'node:fs'

// Страница врача (/c/<код>/d/<id>) показывает сертификаты (ClinicAwards). ClinicSections тянет все разделы сайта клиники
// с их стилями — импорт оттуда добавлял странице врача ~27 КБ gzip скриптов (сборка 2026-12-18: 137 → 110 КБ).
const imports = (file: string) => [...readFileSync(`src/site/${file}`, 'utf8').matchAll(/from '([^']+)'/g)].map((m) => m[1])

test('сертификаты, просмотр фото и заголовок раздела не импортируют ClinicSections', () => {
  for (const file of ['ClinicAwards.tsx', 'PhotoLightbox.tsx', 'SiteBand.tsx']) expect(imports(file), file).not.toContain('./ClinicSections')
})

test('страница врача сама не импортирует ClinicSections (сборка 2026-12-18: в doctor.html нет чанка разделов клиники)', () => {
  expect(imports('DoctorSite.tsx')).not.toContain('./ClinicSections')
  expect(imports('DoctorSite.tsx')).toContain('./ClinicAwards')
})
