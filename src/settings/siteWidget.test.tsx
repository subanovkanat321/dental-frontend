import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import { me, renderApp } from '../test/fixtures'
import { server } from '../test/server'
import { linkSnippet, widgetSnippet } from './siteWidget'

/** «Привлечение пациентов → Запись с вашего сайта»: код виджета с кодом клиники, свои текст, цвет и сторона, ссылки и инструкции. */
afterEach(() => {
  window.location.hash = ''
})

test('код кнопки для сайта — с кодом клиники и выбранными текстом, цветом и стороной; «Скопировать» кладёт его в буфер', async () => {
  window.location.hash = '/settings/site-widget'
  server.use(http.get('*/api/patient/me', () => HttpResponse.json({ ...me, clinic: { ...me.clinic, code: 'abc123' },
    doctors: [{ id: 7, fullName: 'Айгерим Тестова', active: true, telegramLinked: false }] })))
  const user = userEvent.setup()
  renderApp()
  const origin = window.location.origin
  const code = await screen.findByRole('textbox', { name: 'Код для сайта' })
  expect(code).toHaveValue(`<script src="${origin}/widget.js" data-clinic="abc123" data-color="#0E8A80" data-position="right" async></script>`)

  await user.clear(screen.getByRole('textbox', { name: 'Текст кнопки' }))
  await user.type(screen.getByRole('textbox', { name: 'Текст кнопки' }), 'Запись к "нам"')
  await user.click(screen.getByRole('radio', { name: 'Синий' }))
  await user.click(screen.getByRole('button', { name: 'Слева внизу' }))
  const snippet = `<script src="${origin}/widget.js" data-clinic="abc123" data-color="#1A73E8" data-position="left" data-text="Запись к &quot;нам&quot;" async></script>`
  expect(code).toHaveValue(snippet)
  // Предпросмотр: кнопка с тем же текстом открывает окно записи — страницу /c/<код>/embed
  await user.click(screen.getByRole('button', { name: 'Запись к "нам"' }))
  expect(screen.getByTitle('Окно записи (предпросмотр)')).toHaveAttribute('src', '/c/abc123/embed?color=1A73E8')

  await user.click(screen.getByRole('button', { name: 'Скопировать код для сайта' }))
  expect(await screen.findByText('Код скопирован')).toBeInTheDocument()
  await expect(navigator.clipboard.readText()).resolves.toBe(snippet)

  // Прямая ссылка, ссылка на врача и инструкции по конструкторам
  expect(screen.getByRole('link', { name: `${origin}/c/abc123?from=widget#book` })).toBeInTheDocument()
  expect(screen.getByRole('link', { name: `${origin}/c/abc123?from=widget&doctor=7#book` })).toBeInTheDocument()
  const where = screen.getByRole('region', { name: 'Куда вставить' })
  const terms = within(where).getAllByRole('term').map((t) => t.textContent).join(' | ')
  for (const place of ['Tilda', 'WordPress', 'Wix', 'Instagram', 'Linktree', '2ГИС']) expect(terms).toContain(place)
})

test('в коде экранируется всё, что ввели: кавычки и теги не ломают сайт клиники', () => {
  expect(widgetSnippet('https://tish.kg', 'abc123', { text: '"><script>x</script>', color: '#0E8A80', position: 'right' }))
    .toContain('data-text="&quot;&gt;&lt;script&gt;x&lt;/script&gt;"')
  expect(linkSnippet('https://tish.kg', 'abc123', '<b>')).toBe('<a href="https://tish.kg/c/abc123?from=widget#book" data-tish-book>&lt;b&gt;</a>')
})
