import { mount } from '../mount'
import { LabOrderPage } from '../lab/LabOrderPage'

// Фон — внутри: у страниц по ссылке общий фон сайта, у кабинета лаборатории свой
mount(<LabOrderPage />, { background: false })
