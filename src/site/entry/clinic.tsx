import { ClinicSite } from '../ClinicSite'
import { ClinicServicePage } from '../ClinicService'
import { serviceSlugFromPath } from '../../lib/servicePages'
import { mount } from '../mount'

// /c/<код>/u/<раздел> — страница услуги клиники (тот же HTML, что у /c/<код>: nginx отдаёт site/clinic.html)
// Новогоднее оформление рисует сама страница — по настройке клиники (festiveOff)
mount(serviceSlugFromPath() ? <ClinicServicePage /> : <ClinicSite />, { festive: false })
