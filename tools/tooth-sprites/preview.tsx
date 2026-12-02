/**
 * Превью спрайтов зубов (после node scripts/tooth-sprites.mjs): формула со всеми состояниями, молочные зубы,
 * кружок поверхностей и легенда. Открыть: npx vite → /tools/tooth-sprites/preview.html (?theme=dark — тёмная тема).
 * Данные вымышленные.
 */
/* eslint-disable react-refresh/only-export-components -- служебная страница, не модуль с компонентами */
import { useState } from 'react'
import { createRoot } from 'react-dom/client'

import '../../src/tokens.css'
import '../../src/crm.css'
import { SurfacePicker } from '../../src/medical/SurfaceDiagram'
import { ToothFigure, ToothLegendItem } from '../../src/medical/ToothGlyph'
import { ToothFormula } from '../../src/medical/ToothFormula'
import { TOOTH_STATES, type Surface, type ToothState } from '../../src/medical/toothStates'

const CHART: Record<number, [ToothState, Surface[]?]> = {
  16: ['CARIES'], 17: ['FILLING', ['M', 'O']], 14: ['TREATING'], 11: ['CROWN'], 21: ['FILLING'], 24: ['CARIES', ['O', 'D']],
  36: ['FILLING'], 46: ['IMPLANT'], 48: ['MISSING'], 38: ['MISSING'], 33: ['CROWN'], 45: ['CARIES'], 42: ['TREATING', ['B']],
}
const params = new URLSearchParams(location.search)
if (params.get('theme')) document.documentElement.dataset.theme = params.get('theme')!

function Preview() {
  const [surfaces, setSurfaces] = useState<Surface[]>(['M', 'O'])
  return (
    <main style={{ padding: 16, display: 'grid', gap: 24, background: 'var(--page)', color: 'var(--text)', minHeight: '100vh' }}>
      <section className="card-block" style={{ background: 'var(--card)', padding: 12, borderRadius: 12 }}>
        <ToothFormula render={(n) => (
          <button key={n} type="button" className={`tooth${n === 16 ? ' active' : ''}`} data-state={CHART[n]?.[0] ?? 'HEALTHY'} aria-label={`Зуб ${n}`}>
            <ToothFigure number={n} state={CHART[n]?.[0]} surfaces={CHART[n]?.[1]} ring />
          </button>
        )} />
      </section>
      <section className="card-block" style={{ background: 'var(--card)', padding: 12, borderRadius: 12 }}>
        <ToothFormula dentition="PRIMARY" render={(n) => (
          <button key={n} type="button" className="tooth" aria-label={`Зуб ${n}`}><ToothFigure number={n} state={n === 54 ? 'CARIES' : undefined} /></button>
        )} />
      </section>
      <section style={{ display: 'flex', gap: 24, flexWrap: 'wrap' }}>
        {[16, 26, 36, 46, 11].map((n) => <SurfacePicker key={n} number={n} value={surfaces} onChange={setSurfaces} state="CARIES" />)}
      </section>
      <p className="tooth-legend">{(Object.keys(TOOTH_STATES) as ToothState[]).map((s) => <ToothLegendItem key={s} state={s} label={TOOTH_STATES[s][0]} />)}</p>
    </main>
  )
}

createRoot(document.getElementById('root')!).render(<Preview />)
