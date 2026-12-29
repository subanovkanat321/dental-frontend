/** Проба большого зуба с имплантом: «По частям» */
import { createRoot } from 'react-dom/client'
import { ToothStage } from '../../src/medical/ToothStage'
import '../../src/tokens.css'
import '../../src/crm.css'

createRoot(document.getElementById('root')!).render(<div style={{ maxWidth: 560, margin: 'auto' }}><ToothStage number={36} look={{ state: 'IMPLANT', surfaces: null, endo: 'NONE', canals: null } as never} /></div>)
