/** Проба окна «Зубы в 3D» с вымышленной картой. ?kid — молочный прикус */
import { createRoot } from 'react-dom/client'
import { Jaw3dDialog } from '../../src/jaw3d/Jaw3dDialog'
import { jawSlots } from '../../src/jaw3d/model'
import '../../src/tokens.css'
import '../../src/crm.css'

const kid = location.search.includes('kid')
const slots = jawSlots(kid ? [{ number: 74, state: 'CARIES' }] : [{ number: 36, state: 'CARIES' }, { number: 46, state: 'MISSING' }, { number: 14, state: 'CROWN', endo: 'CANALS_FILLED' }, { number: 25, state: 'FILLING' }, { number: 44, state: 'TREATING' }, { number: 15, state: 'IMPLANT' }],
  kid ? 'PRIMARY' : 'PERMANENT', new Set([13]), new Set([42]))
createRoot(document.getElementById('root')!).render(<Jaw3dDialog title="Зубы в 3D" sub="Цветом по карте пациента · модель общая, не снимок" slots={slots} onClose={() => undefined}
  info={(_s, t) => <section className="card-block jaw3d-card"><h3>Зуб {t.number}</h3></section>} />)
