import { render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

import { me } from '../test/fixtures'
import { PaperSheet } from './PrintSheet'

function sheet(logoUrl?: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } })
  client.setQueryData(['me'], { ...me, clinic: { ...me.clinic!, brandName: 'Стоматология «Тест»', logoUrl } })
  return render(
    <QueryClientProvider client={client}>
      <PaperSheet format="a4"><p>Текст листа</p></PaperSheet>
    </QueryClientProvider>,
  )
}

test('шапка документа: логотип клиники слева от названия, если он загружен', () => {
  const { container } = sheet('/web/clinic-logo/5')
  expect(container.querySelector('.doc-head.with-logo img.doc-logo')).toHaveAttribute('src', '/web/clinic-logo/5')
  expect(screen.getByText('Стоматология «Тест»')).toBeInTheDocument()
})

test('без логотипа — шапка как раньше', () => {
  const { container } = sheet()
  expect(container.querySelector('.doc-logo')).toBeNull()
  expect(container.querySelector('.doc-head')).not.toHaveClass('with-logo')
})
