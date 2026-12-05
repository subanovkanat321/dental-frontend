import { useQuery } from '@tanstack/react-query'

import { api, unwrap, type Schemas } from '../api/client'
import { signedSom } from '../earnings/earnings'
import { somText } from '../lib/time'

type Row = Schemas['NetMonthRow']

/** Тот же запрос и кэш, что у «Итога месяца по врачам»: руководителю — строки врачей, врачу сервер отвечает 403. */
function useNetMonth(month: string) {
  return useQuery({
    queryKey: ['net-month', 'clinic', month],
    queryFn: () => unwrap(api.GET('/api/finance/net-month', { params: { query: { month } } })),
    retry: false,
  })
}

/**
 * Деньги частного врача (или всех врачей вместе — строка «Итого по врачам», сумма строк) из строки «Итога месяца по врачам»:
 * выручка − аренда − доля клиники − материалы − его расходы − доля общих = «Чистыми» (doctorNetSom сервера). Материалы — всё
 * списанное на его приёмы, со склада клиники и с его личного (плюс потери личного склада): в клинике «врачи работают
 * независимо» это расход врача, в прибыль клиники оно не входит.
 */
function netParts(r: Row, whose: 'его' | 'их'): string[] {
  return [
    `выручка ${somText(r.revenueSom)}`,
    r.rentSom > 0 ? `аренда −${somText(r.rentSom)}` : null,
    r.revenueSom - r.earnedSom > 0 ? `доля клиники −${somText(r.revenueSom - r.earnedSom)}` : null,
    r.materialsSom + r.lossesSom > 0 ? `материалы ≈ −${somText(r.materialsSom + r.lossesSom)}` : null,
    r.expensesSom > 0 ? `${whose} расходы −${somText(r.expensesSom)}` : null,
    r.sharedExpensesSom > 0 ? `доля общих −${somText(r.sharedExpensesSom)}` : null,
  ].filter((x): x is string => x != null)
}

/**
 * Выбран один врач в «Касса → Расходы» независимой клиники — взгляд с его стороны: его выручка, аренда, материалы, расходы
 * и доля общих, итог — «Чистыми», то же число, что у врача в «Мой заработок» (строка «Итога месяца по врачам»,
 * GET /api/finance/net-month; тот же запрос и кэш, что у таблицы). Видит только руководитель — врачу сервер отвечает 403.
 */
export function DoctorNetLine({ month, doctorId }: { month: string; doctorId: number }) {
  const q = useNetMonth(month)
  const r = q.data?.rows?.find((x) => x.doctorId === doctorId)
  if (!r || r.doctorNetSom == null) return null
  return (
    <p className="small" aria-label="Деньги врача за месяц">
      Деньги врача (у него на руках): {netParts(r, 'его').join(' · ')} → <b className={r.doctorNetSom < 0 ? 'tone-bad' : 'tone-ok'}>Чистыми {signedSom(r.doctorNetSom)}</b>
      <span className="hint"> — как в его «Мой заработок». Клинике он должен {signedSom(r.clinicSom)}.</span>
    </p>
  )
}

/**
 * «Все врачи вместе» под «Деньгами клиники» (вся клиника, «врачи работают независимо»): та же разбивка, что у одного врача, по
 * строке «Итого по врачам» — сумма строк врачей, поэтому сходится с ними до сома. Это деньги врачей — справочно.
 */
export function AllDoctorsNetLine({ month }: { month: string }) {
  const q = useNetMonth(month)
  const t = q.data?.total
  if (!t || t.doctorNetSom == null || !(q.data?.rows ?? []).some((r) => r.selfEmployed)) return null
  return (
    <p className="small" aria-label="Все врачи вместе">
      Все врачи вместе (их деньги, справочно): {netParts(t, 'их').join(' · ')} → <b className={t.doctorNetSom < 0 ? 'tone-bad' : 'tone-ok'}>Чистыми {signedSom(t.doctorNetSom)}</b>
    </p>
  )
}
