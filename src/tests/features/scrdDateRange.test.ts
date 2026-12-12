import { describe, expect, it } from 'vitest'
import { filterJournalRowsByDateRange } from '@/features/scrd/lib/journalDateRange'

describe('filterJournalRowsByDateRange', () => {
  const rows = [
    { date: '2026-10-31', id: 'before' },
    { date: '2026-11-01T04:30:00.000Z', id: 'from' },
    { date: '2026-11-05', id: 'middle' },
    { date: '2026-11-09', id: 'to' },
    { date: '2026-11-10', id: 'after' }
  ]

  it('includes both selected dates and rows within the range', () => {
    expect(filterJournalRowsByDateRange(rows, '2026-11-01', '2026-11-09').map((r) => r.id)).toEqual(
      ['from', 'middle', 'to']
    )
  })

  it('returns no rows when the selected range is reversed', () => {
    expect(filterJournalRowsByDateRange(rows, '2026-11-09', '2026-11-01')).toEqual([])
  })
})
