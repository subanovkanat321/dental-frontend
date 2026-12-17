import type { DoctorOption } from '../layout/DoctorFilter'

/** «Общий» склад — первым пунктом, со значком 📦: его выбирают чаще всего. */
export const SHARED_OPTION: DoctorOption<number | 'shared'> = { id: 'shared', name: 'Общий склад', icon: '📦', color: 'var(--hint)', sub: 'для всей клиники' }
