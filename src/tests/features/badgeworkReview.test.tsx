import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'

vi.mock('@/shared/lib/firestoreSync', () => ({
  persistDoc: vi.fn(),
  deleteDocById: vi.fn(),
  hydrateCollection: vi.fn(),
  reportHydrateFailure: vi.fn(),
  stripUndefined: <T,>(d: T) => d
}))
vi.mock('@/app/store/auditLog.store', () => ({ appendAuditLog: vi.fn() }))
vi.mock('@/shared/lib/firebase', () => ({ auth: {}, db: {} }))
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, options?: Record<string, unknown>) =>
      options ? `${key} ${JSON.stringify(options)}` : key
  })
}))

import { useProgramReportsStore } from '@/features/programReports/store/programReports.store'
import type { ProgramReportLineItem } from '@/features/programReports/types/programReports.types'
import { BadgeworkModeModal } from '@/features/programReports/components/BadgeworkModeModal'
import { BadgeworkReportDetail } from '@/features/programReports/components/BadgeworkReportDetail'
import type { LeaderBadgeworkSubmission } from '@/features/troopLeaderSubmissions/types/badgeworkSubmission.types'

// Staff review a member's Badgework report before its numbers go into Program Reports: the
// review shows the report's tables and whether that district and month already has numbers, and
// approval first asks whether to add to them or replace them.

const KEY = '2026-2027|4'

const lineItems: ProgramReportLineItem[] = [
  {
    id: 'id-1.b.1',
    section: 'badgework',
    code: '1.b.1',
    label: 'Badgework — Eight Point Challenge',
    shape: 'ageLevelBreakdown',
    scope: 'district',
    tracksGoalMetrics: true,
    districtMonthlyBreakdowns: { 'Vigan I': { [KEY]: { junior: 9 } } }
  },
  {
    id: 'id-1.1',
    section: 'badgework',
    code: '1.1',
    label: 'Number of Girls Earned Badges',
    shape: 'categoryAgeLevelBreakdown',
    scope: 'district',
    tracksGoalMetrics: true,
    categories: [{ key: 'arts', label: 'Arts' }],
    districtMonthlyCategoryBreakdowns: {}
  }
]

const submission: LeaderBadgeworkSubmission = {
  id: 'sub-1',
  submittedByUid: 'uid-1',
  submittedByEmail: 'leah@example.com',
  submittedByName: 'Leah Account',
  status: 'pending',
  createdAt: '2026-11-20T08:00:00.000Z',
  updatedAt: '2026-11-20T08:00:00.000Z',
  source: 'website',
  district: 'Vigan I',
  programYear: '2026-2027',
  monthIndex: 4,
  coverage: 'troop',
  coverageName: 'Troop 12',
  tables: {
    '1.b.1': { earned: { junior: 5 }, awardedAgainstGoal: 2 },
    '1.1': { population: { junior: 20 }, categories: { arts: { junior: 3 } } }
  }
}

beforeEach(() => {
  useProgramReportsStore.setState({ lineItems, hydrated: true })
})

describe('BadgeworkReportDetail', () => {
  it('shows each submitted table and whether numbers already exist', () => {
    render(<BadgeworkReportDetail submission={submission} />)
    expect(screen.getByText('1.b.1 Badgework — Eight Point Challenge')).toBeTruthy()
    expect(screen.getByText('1.1 Number of Girls Earned Badges')).toBeTruthy()
    expect(screen.getByText('Arts')).toBeTruthy()
    expect(screen.getAllByText('badgeworkReports.recorded')).toHaveLength(1)
    expect(screen.getAllByText('badgeworkReports.nothingRecorded')).toHaveLength(1)
    // 1.1 has no district rows yet, so Vigan I is new there.
    expect(screen.getAllByText(/badgeworkReports\.newDistrict/)).toHaveLength(1)
  })
})

describe('BadgeworkModeModal', () => {
  const props = {
    open: true,
    report: 'Vigan I — November 2026',
    codes: ['1.b.1'],
    onCancel: vi.fn()
  }

  it('pre-selects Add for a troop report and passes the choice on', () => {
    const onConfirm = vi.fn()
    render(<BadgeworkModeModal {...props} suggested="add" onConfirm={onConfirm} />)
    expect(
      (screen.getByRole('radio', { name: /badgeworkReports\.add\b/ }) as HTMLInputElement).checked
    ).toBe(true)
    fireEvent.click(screen.getByText('badgeworkReports.continue'))
    expect(onConfirm).toHaveBeenCalledWith('add')
  })

  it('pre-selects Replace for a whole-district report', () => {
    const onConfirm = vi.fn()
    render(<BadgeworkModeModal {...props} suggested="replace" onConfirm={onConfirm} />)
    expect(
      (screen.getByRole('radio', { name: /badgeworkReports\.replace\b/ }) as HTMLInputElement)
        .checked
    ).toBe(true)
    fireEvent.click(screen.getByRole('radio', { name: /badgeworkReports\.add\b/ }))
    fireEvent.click(screen.getByText('badgeworkReports.continue'))
    expect(onConfirm).toHaveBeenCalledWith('add')
  })
})
