import { useQuery } from '@tanstack/react-query'

import { api, unwrap } from '../api/client'
import { signedSom } from '../earnings/earnings'
import { somText } from '../lib/time'

/**
 * Выбран один врач в «Касса → Расходы» независимой клиники — взгляд с его стороны: его выручка, аренда, материалы, расходы
 * и доля общих, итог — «Чистыми», то же число, что у врача в «Мой заработок» (строка «Итога месяца по врачам»,
 * GET /api/finance/net-month; тот же запрос и кэш, что у таблицы). Видит только руководитель — врачу сервер отвечает 403.
 */
export function DoctorNetLine({ month, doctorId }: { month: string; doctorId: number }) {
  const q = useQuery({
    queryKey: ['net-month', 'clinic', month],
    queryFn: () => unwrap(api.GET('/api/finance/net-month', { params: { query: { month } } })),
    retry: false,
  })
  const r = q.data?.rows?.find((x) => x.doctorId === doctorId)
  if (!r || r.doctorNetSom == null) return null
  const parts = [
    `выручка ${somText(r.revenueSom)}`,
    r.rentSom > 0 ? `аренда −${somText(r.rentSom)}` : null,
    r.revenueSom - r.earnedSom > 0 ? `доля клиники −${somText(r.revenueSom - r.earnedSom)}` : null,
    r.materialsSom + r.lossesSom > 0 ? `материалы ≈ −${somText(r.materialsSom + r.lossesSom)}` : null,
    r.expensesSom > 0 ? `его расходы −${somText(r.expensesSom)}` : null,
    r.sharedExpensesSom > 0 ? `доля общих −${somText(r.sharedExpensesSom)}` : null,
  ].filter(Boolean)
  return (
    <p className="small" aria-label="Деньги врача за месяц">
      Деньги врача (у него на руках): {parts.join(' · ')} → <b className={r.doctorNetSom < 0 ? 'tone-bad' : 'tone-ok'}>Чистыми {signedSom(r.doctorNetSom)}</b>
      <span className="hint"> — как в его «Мой заработок». Клинике он должен {signedSom(r.clinicSom)}.</span>
    </p>
  )
}
