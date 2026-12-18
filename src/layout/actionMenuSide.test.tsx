import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ActionMenu } from './ActionMenu'

const items = Array.from({ length: 10 }, (_, i) => ({ label: `Пункт ${i + 1}`, onSelect: () => undefined }))

function place(top: number, height = 32) {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ top, bottom: top + height, left: 900, right: 940, width: 40, height, x: 900, y: top, toJSON: () => ({}) } as DOMRect)
}

afterEach(() => vi.restoreAllMocks())

// «⋯» в шапке карточки приёма — у верха окна: список не уходит за верх (владелец, 2026-12-18: виден был один «Удалить запись»)
test('кнопка у верха невысокого окна: список вниз, с прокруткой по месту до низа окна', async () => {
  window.innerHeight = 560
  place(40)
  render(<ActionMenu label="Ещё действия" items={items} buttonLabel="Ещё действия" content="⋯" caret={false} align="right" />)
  await userEvent.click(screen.getByRole('button', { name: 'Ещё действия' }))
  const menu = screen.getByRole('menu', { name: 'Ещё действия' })
  expect(menu).not.toHaveClass('up')
  expect(menu.style.maxHeight).toBe(`${560 - 72 - 16}px`)
  expect(menu.style.overflowY).toBe('auto')
})

test('кнопка внизу окна: список вверх', async () => {
  window.innerHeight = 900
  place(820)
  render(<ActionMenu label="Статус" items={items} />)
  await userEvent.click(screen.getByRole('button', { name: /Статус/ }))
  expect(screen.getByRole('menu', { name: 'Статус' })).toHaveClass('up')
})
