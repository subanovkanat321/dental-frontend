import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { existsSync } from 'node:fs'
import { http, HttpResponse } from 'msw'

import { server } from '../test/server'
import { Tour } from './Tour'
import { TOUR_START, TOUR_STEPS, TOUR_TRY } from './tourSteps'
import type { Links } from './web'

test('«Тур по Tish»: 9 слайдов — скриншот с alt, заголовок и польза; «Попробовать бесплатно» в шапке, на последнем слайде и внизу → /start?from=tour', async () => {
  server.use(http.get('*/web/links', () => HttpResponse.json({ supportWhatsapp: '996770444555' } satisfies Links)))
  const { container } = render(<Tour />)
  expect(screen.getByRole('heading', { level: 1, name: 'Как клиника работает в Tish — за 9 шагов' })).toBeInTheDocument()
  expect(TOUR_STEPS).toHaveLength(9)
  const steps = within(screen.getByRole('list', { name: /Шаги/ })).getAllByRole('listitem')
  expect(steps).toHaveLength(9)
  steps.forEach((li, i) => {
    const step = TOUR_STEPS[i]!
    expect(within(li).getByRole('heading', { level: 2, name: step.title })).toBeInTheDocument()
    expect(within(li).getByText(step.text)).toBeInTheDocument()
    const img = within(li).getByRole('img', { name: step.alt })
    expect(img).toHaveAttribute('src', `/tour/${step.img}.webp`)
    expect(existsSync(`public/tour/${step.img}.webp`)).toBe(true)
    // Первый скриншот — сразу, остальные — лениво: страница лёгкая
    expect(img).toHaveAttribute('loading', i === 0 ? 'eager' : 'lazy')
    // Кнопка регистрации — только на последнем слайде, на остальных её нет (её путали с «начать тур»)
    expect(within(li).queryAllByRole('link', { name: TOUR_TRY })).toHaveLength(i === 8 ? 1 : 0)
  })
  expect(TOUR_STEPS.map((s) => s.img)).toEqual(['raspisanie', 'zapis', 'samozapis', 'napominaniya', 'kartochka', 'kassa', 'zarabotok', 'ozhidanie', 'pozvat'])
  // Компактная кнопка вверху справа — в шапке
  expect(within(container.querySelector('header')!).getByRole('link', { name: TOUR_TRY })).toHaveAttribute('href', TOUR_START)
  // Все «Попробовать бесплатно» — регистрация с меткой тура: шапка, последний слайд, низ страницы; «Начать» больше нет
  const tries = screen.getAllByRole('link', { name: TOUR_TRY })
  expect(tries).toHaveLength(3)
  for (const a of tries) expect(a).toHaveAttribute('href', TOUR_START)
  expect(screen.queryByRole('link', { name: 'Начать' })).not.toBeInTheDocument()
  expect(TOUR_START).toBe('/start?from=tour')
  expect(await screen.findByRole('link', { name: /Спросить в WhatsApp/ })).toHaveAttribute('href', 'https://wa.me/996770444555')
  // Срок пробного периода не называем; устаревшее (ИИ-диктовка, МКБ, отзывы 2ГИС) — не в туре
  expect(container.textContent).not.toMatch(/\d+\s*(дн|месяц)/)
  expect(container.textContent).not.toMatch(/ИИ|диктов|МКБ|2ГИС/)
  // alt у всех картинок, кроме значка-логотипа (он с пустым alt — декоративный)
  for (const img of container.querySelectorAll('img')) expect(img.getAttribute('alt')).not.toBeNull()
})

test('«Тур по Tish»: слайд-шоу — стрелки, точки и клавиши ←/→ (и без фокуса), «N из 9» объявляется', async () => {
  const user = userEvent.setup()
  render(<Tour />)
  const prev = screen.getByRole('button', { name: 'Предыдущий шаг' })
  const next = screen.getByRole('button', { name: 'Следующий шаг' })
  expect(prev).toBeDisabled()
  const dots = within(screen.getByRole('group', { name: 'Перейти к шагу' })).getAllByRole('button')
  expect(dots).toHaveLength(9)
  expect(dots[0]).toHaveAttribute('aria-current', 'step')
  expect(screen.getByText('1 из 9')).toBeInTheDocument()
  await user.click(next)
  expect(dots[1]).toHaveAttribute('aria-current', 'step')
  expect(screen.getByText(/^Шаг 2 из 9: /)).toBeInTheDocument()
  expect(screen.getByText('2 из 9')).toBeInTheDocument()
  await user.click(dots[8]!)
  expect(next).toBeDisabled()
  expect(screen.getByText(`Шаг 9 из 9: ${TOUR_STEPS[8]!.title}`)).toBeInTheDocument()
  // Клавиатура: фокус на ленте, ← — назад
  screen.getByRole('list', { name: /Шаги/ }).focus()
  await user.keyboard('{ArrowLeft}')
  expect(dots[7]).toHaveAttribute('aria-current', 'step')
  await user.keyboard('{ArrowRight}')
  expect(dots[8]).toHaveAttribute('aria-current', 'step')
  // Без фокуса (открыли страницу на компьютере) ←/→ тоже листают
  ;(document.activeElement as HTMLElement | null)?.blur()
  await user.keyboard('{ArrowLeft}{ArrowLeft}')
  expect(dots[6]).toHaveAttribute('aria-current', 'step')
})
