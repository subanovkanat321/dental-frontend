import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { expect, test } from 'vitest'
import { server } from '../test/server'
import { HelpFab } from './HelpFab'
import { tidyRole } from './tidyRole'
import type { Links } from './web'

test('должность врача без «|» и прочего мусора по краям, середина — как есть', () => {
  expect(tidyRole('Врач-стоматолог|')).toBe('Врач-стоматолог')
  expect(tidyRole(' | Ортодонт / ')).toBe('Ортодонт')
  expect(tidyRole('Терапевт | Хирург')).toBe('Терапевт | Хирург')
  expect(tidyRole('|')).toBeNull()
  expect(tidyRole(null)).toBeNull()
})

test('кнопка справа внизу: «Написать в WhatsApp» с готовым сообщением и «Позвонить» — номера из «Сведений о платформе»', async () => {
  server.use(http.get('/web/links', () => HttpResponse.json({ supportWhatsapp: '996770444555', supportPhones: ['996555000111'] } satisfies Links)))
  render(<HelpFab lang="ru" />)
  await userEvent.click(screen.getByRole('button', { name: 'Помочь с выбором клиники' }))
  const wa = await screen.findByRole('menuitem', { name: /Написать в WhatsApp/ })
  await expect.poll(() => wa.getAttribute('href')).toContain('https://wa.me/996770444555?text=')
  expect(screen.getByRole('menuitem', { name: /Позвонить/ })).toHaveAttribute('href', 'tel:+996555000111')
  await userEvent.click(screen.getByRole('button', { name: 'Закрыть' }))
  expect(screen.queryByRole('menu')).not.toBeInTheDocument()
})
