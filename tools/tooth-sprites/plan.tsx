/**
 * Превью зубного ряда листа «План лечения» (после node scripts/tooth-row.mjs): обычный план, все состояния, сменный и молочный
 * прикус. Открыть: npx vite → /tools/tooth-sprites/plan.html (?only=plan — один вариант). Данные вымышленные.
 */
import { createRoot } from 'react-dom/client'

import '../../src/tokens.css'
import '../../src/print/print.css'
import type { Dentition } from '../../src/medical/dentition'
import type { PlanTooth } from '../../src/medical/PlanFormula'
import { toothWork } from '../../src/medical/planKinds'
import { translator } from '../../src/patient/i18n'
import '../../src/plan/planSheet.css'
import { PlanPanoChart } from '../../src/print/PlanPanoChart'

type Step = { tooth: number; title: string; doneAt?: string }
type Case = { dentition: Dentition; teeth: PlanTooth[]; steps: Step[] }
const t = (number: number, state: PlanTooth['state'], more: Partial<PlanTooth> = {}) => ({ number, state, ...more }) as PlanTooth

const CASES: Record<string, Case> = {
  plan: {
    dentition: 'PERMANENT',
    teeth: [t(16, 'CARIES'), t(26, 'CARIES'), t(36, 'CARIES'), t(46, 'MISSING'), t(24, 'FILLING', { surfaces: ['O'] }), t(18, 'MISSING'), t(11, 'CARIES')],
    steps: [
      { tooth: 16, title: 'Лечение каналов' }, { tooth: 16, title: 'Коронка циркониевая' }, { tooth: 26, title: 'Пломба' },
      { tooth: 46, title: 'Имплант' }, { tooth: 38, title: 'Удаление зуба' }, { tooth: 11, title: 'Пломба' }, { tooth: 36, title: 'Пломба', doneAt: '2026-12-01' },
    ],
  },
  states: {
    dentition: 'PERMANENT',
    teeth: [
      t(17, 'CARIES'), t(16, 'FILLING'), t(15, 'CROWN'), t(14, 'TREATING'), t(13, 'FILLING', { surfaces: ['M', 'O'] }), t(11, 'CARIES'), t(21, 'CROWN'), t(22, 'FILLING'), t(24, 'MISSING'), t(25, 'MISSING'),
      t(26, 'IMPLANT'), t(27, 'FILLING', { endo: 'CANALS_FILLED' }), t(36, 'TREATING', { endo: 'PULP_REMOVED' }), t(37, 'CARIES', { surfaces: ['O', 'D'] }), t(46, 'IMPLANT'), t(47, 'MISSING'),
      t(48, 'MISSING'), t(45, 'CROWN', { endo: 'CANALS_FILLED' }), t(41, 'CARIES'), t(33, 'CROWN'),
    ],
    steps: [],
  },
  mixed: { dentition: 'MIXED', teeth: [t(55, 'CARIES'), t(65, 'CARIES'), t(74, 'CARIES')], steps: [{ tooth: 55, title: 'Пломба' }, { tooth: 65, title: 'Пломба' }, { tooth: 74, title: 'Удаление' }] },
  primary: { dentition: 'PRIMARY', teeth: [t(55, 'CARIES')], steps: [{ tooth: 55, title: 'Пломба' }] },
}

const only = new URLSearchParams(location.search).get('only')

createRoot(document.getElementById('root')!).render(
  <main className="print-sheet by-kind" style={{ padding: 16, display: 'grid', gap: 20, background: '#fff', maxWidth: 'none', width: 'auto', margin: 0 }}>
    {Object.entries(CASES).filter(([k]) => !only || only.split(',').includes(k)).map(([k, c]) => (
      <div key={k} id={k}><PlanPanoChart dentition={c.dentition} teeth={c.teeth} work={toothWork(c.steps)} t={translator('ru')} /></div>
    ))}
  </main>,
)
