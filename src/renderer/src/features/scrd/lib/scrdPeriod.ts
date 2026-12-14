import { formatDate, toInputDate } from '@/shared/lib/utils'

/** The SCRD page's From/To, as the date inputs give them (YYYY-MM-DD, both days included). */
export interface ScrdPeriod {
  dateFrom: string
  dateTo: string
}

/** Where a record falls against the period. An undated record counts as before it: part of the
 *  balance carried into every period, never one period's activity (the journals leave it out). */
export function periodPosition(
  date: string | undefined,
  { dateFrom, dateTo }: ScrdPeriod
): 'before' | 'in' | 'after' {
  const day = toInputDate(date)
  if (day === '' || day < dateFrom) return 'before'
  return day <= dateTo ? 'in' : 'after'
}

function isWholeMonth({ dateFrom, dateTo }: ScrdPeriod): boolean {
  if (!dateFrom.endsWith('-01') || dateFrom.slice(0, 7) !== dateTo.slice(0, 7)) return false
  const [year, month] = dateFrom.split('-').map(Number)
  return Number(dateTo.slice(8, 10)) === new Date(year, month, 0).getDate()
}

/** "November 2026" for exactly one calendar month (what the Council's statement is titled by);
 *  otherwise the dates, also returned as `periodLabel` so the export titles it as a period. */
export function scrdPeriodLabels(period: ScrdPeriod): { monthLabel: string; periodLabel?: string } {
  if (isWholeMonth(period)) {
    return {
      monthLabel: new Date(`${period.dateFrom}T12:00:00`).toLocaleDateString('en-PH', {
        month: 'long',
        year: 'numeric'
      })
    }
  }
  const periodLabel = `${formatDate(`${period.dateFrom}T12:00:00`)} – ${formatDate(`${period.dateTo}T12:00:00`)}`
  return { monthLabel: periodLabel, periodLabel }
}
