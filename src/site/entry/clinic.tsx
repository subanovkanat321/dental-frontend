import { ClinicSite } from '../ClinicSite'
import { ClinicServicePage } from '../ClinicService'
import { serviceSlugFromPath } from '../../lib/servicePages'
import { mount } from '../mount'

// /c/<код>/u/<раздел> — страница услуги клиники (тот же HTML, что у /c/<код>: nginx отдаёт site/clinic.html)
mount(serviceSlugFromPath() ? <ClinicServicePage /> : <ClinicSite />)
