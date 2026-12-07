import { render, screen } from '@testing-library/react'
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

test('кружок WhatsApp справа внизу — сразу чат с готовым сообщением; номер из «Сведений о платформе»', async () => {
  server.use(http.get('/web/links', () => HttpResponse.json({ supportWhatsapp: '996770444555' } satisfies Links)))
  render(<HelpFab lang="ru" />)
  const wa = screen.getByRole('link', { name: 'Написать в WhatsApp' })
  await expect.poll(() => wa.getAttribute('href')).toContain('https://wa.me/996770444555?text=')
})
