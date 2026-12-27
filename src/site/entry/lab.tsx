import { LabSite } from '../lab/LabSite'
import { mount } from '../mount'

// /lab/<код> — страница лаборатории для клиник; снежинки ей ни к чему
mount(<LabSite />, { festive: false })
