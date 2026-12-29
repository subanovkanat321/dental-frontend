import { fireEvent, render, screen, within } from '@testing-library/react'
import { expect, it } from 'vitest'

import { HomeMenu } from './HomeMenu'

it('три полоски: все главы по группам; Escape закрывает и возвращает фокус', () => {
  render(<HomeMenu lang="ru"><button type="button">Кыр</button></HomeMenu>)
  const button = screen.getByRole('button', { name: 'Меню: все разделы сайта' })
  expect(screen.queryByRole('navigation')).toBeNull()
  fireEvent.click(button)
  const menu = within(screen.getByRole('navigation'))
  expect(menu.getAllByRole('heading').map((h) => h.textContent)).toEqual(['Для пациентов', 'Для клиник', 'Для лабораторий и техников', 'Ещё'])
  expect(menu.getByRole('link', { name: 'Тур по программе' })).toHaveAttribute('href', '/tour')
  expect(menu.getByRole('link', { name: 'Кабинет лаборатории' })).toHaveAttribute('href', '/labs')
  expect(menu.getByRole('button', { name: 'Кыр' })).toBeInTheDocument()
  fireEvent.keyDown(document, { key: 'Escape' })
  expect(screen.queryByRole('navigation')).toBeNull()
  expect(button).toHaveFocus()
})
