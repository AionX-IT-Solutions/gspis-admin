import { toInputDate } from '@/shared/lib/utils'

export function filterJournalRowsByDateRange<T extends { date: string }>(
  rows: T[],
  dateFrom: string,
  dateTo: string
): T[] {
  return rows.filter((row) => {
    const date = toInputDate(row.date)
    return date !== '' && date >= dateFrom && date <= dateTo
  })
}
