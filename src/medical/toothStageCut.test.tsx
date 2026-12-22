import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { ToothStage } from './ToothStage'

/**
 * «Целый зуб / В разрезе» при рассказе «Как лечили» (2026-12-22, владелец: «показывает половину зуба, а выбор стоит
 * “целый”; в разрезе кариеса не видно»): разрез сам включается только на шагах про нерв и каналы, переключатель
 * показывает то, что на экране, и пока идёт рассказ — не нажимается. 3D подменён: нужны только подсказки шагов.
 */
let emit: { step: (i: number) => void; end: () => void } | null = null
vi.mock('../atlas/webgl', () => ({ hasWebGL: () => true }))
vi.mock('../tooth3d/ToothViewer', () => ({
  default: ({ onStoryStep, onStoryEnd }: { onStoryStep: (i: number) => void; onStoryEnd: () => void }) => {
    emit = { step: onStoryStep, end: onStoryEnd }
    return <div data-testid="viewer" />
  },
}))

const steps = [
  { step: 'caries' as const, text: 'Был кариес' },
  { step: 'pulpitis' as const, text: 'Воспалился нерв' },
  { step: 'fill' as const, text: 'Поставили пломбу' },
]

test('разрез включается на шаге про нерв и снимается на пломбе; переключатель это показывает', async () => {
  render(<ToothStage number={27} look={{ state: 'FILLING', surfaces: ['O'] }} invite="Посмотрите" story={steps} />)
  const whole = await screen.findByRole('button', { name: 'Целый зуб' })
  const cut = screen.getByRole('button', { name: 'В разрезе' })
  expect(whole).toHaveAttribute('aria-pressed', 'true')
  await userEvent.click(screen.getByRole('button', { name: '▶ Как лечили' }))
  // Кариес — на поверхности: зуб целый, пятна видны
  act(() => emit!.step(0))
  expect(whole).toHaveAttribute('aria-pressed', 'true')
  // Нерв — внутри: разрез, переключатель показывает «В разрезе» и пока рассказ идёт — не нажимается
  act(() => emit!.step(1))
  expect(cut).toHaveAttribute('aria-pressed', 'true')
  expect(cut).toBeDisabled()
  // Пломба — снова целый
  act(() => emit!.step(2))
  expect(whole).toHaveAttribute('aria-pressed', 'true')
  // Рассказ кончился — переключатель снова в руках у человека, свой выбор не потерян
  act(() => emit!.end())
  expect(cut).toBeEnabled()
  await userEvent.click(cut)
  expect(cut).toHaveAttribute('aria-pressed', 'true')
})
