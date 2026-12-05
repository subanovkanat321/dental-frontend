import { sitePageFor } from '../../vite.config'

test('npm run dev: короткие адреса сайта открывают свои страницы, как nginx на проде', () => {
  expect(sitePageFor('/clinics')).toBe('/site/clinics.html')
  expect(sitePageFor('/clinics/')).toBe('/site/clinics.html')
  expect(sitePageFor('/c/demo-1')).toBe('/site/clinic.html')
  expect(sitePageFor('/c/demo-1/u/implantaciya')).toBe('/site/clinic.html')
  expect(sitePageFor('/c/demo-1/d/12')).toBe('/site/doctor.html')
  expect(sitePageFor('/prices')).toBe('/site/prices.html')
  expect(sitePageFor('/prices/udalenie-zuba')).toBe('/site/prices.html')
  expect(sitePageFor('/prices/udalenie-zuba/bishkek')).toBe('/site/prices.html')
  expect(sitePageFor('/prices/a/b/c')).toBeNull()
  expect(sitePageFor('/learn/implant')).toBe('/site/learn.html')
  expect(sitePageFor('/r/abc')).toBe('/site/review.html')
  expect(sitePageFor('/pay/tok')).toBe('/site/pay.html')
  expect(sitePageFor('/about')).toBe('/site/about.html')
  expect(sitePageFor('/x')).toBe('/site/x.html')
  expect(sitePageFor('/doc')).toBe('/site/doc.html')
  expect(sitePageFor('/privacy')).toBe('/site/privacy.html')
  expect(sitePageFor('/terms')).toBe('/site/terms.html')
  expect(sitePageFor('/account-delete')).toBe('/site/account-delete.html')
  // CRM, Mini App, картинки сайта и сами HTML сайта — как есть
  expect(sitePageFor('/')).toBeNull()
  expect(sitePageFor('/start')).toBeNull()
  expect(sitePageFor('/about/hero.png')).toBeNull()
  expect(sitePageFor('/site/clinic.html')).toBeNull()
  expect(sitePageFor('/api/patient/me')).toBeNull()
})

test('статьи «Полезно знать»: /articles и /articles/<статья>', () => {
  expect(sitePageFor('/articles')).toBe('/site/articles.html')
  expect(sitePageFor('/articles/skolko-stoit-implant')).toBe('/site/articles.html')
  expect(sitePageFor('/articles/a/b')).toBeNull()
})
