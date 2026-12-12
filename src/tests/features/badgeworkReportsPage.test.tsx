import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const toast = vi.hoisted(() => ({
  success: vi.fn(),
  error: vi.fn(),
  info: vi.fn(),
  warning: vi.fn()
}))
const permissions = vi.hoisted(() => ({ granted: new Set<string>() }))

vi.mock('@/shared/lib/firestoreSync', () => ({
  persistDoc: vi.fn(),
  deleteDocById: vi.fn(),
  hydrateCollection: vi.fn(async () => []),
  reportHydrateFailure: vi.fn(),
  stripUndefined: <T,>(d: T) => d
}))
vi.mock('@/app/store/auditLog.store', () => ({ appendAuditLog: vi.fn() }))
vi.mock('@/shared/lib/firebase', () => ({ auth: {}, db: {} }))
vi.mock('@/app/hooks/useToast', () => ({ useToast: () => toast }))
vi.mock('@/app/hooks/usePermissions', () => ({
  usePermissions: () => ({ hasPermission: (p: string) => permissions.granted.has(p) })
}))
vi.mock('@/shared/hooks/useSkeletonLoading', () => ({ useSkeletonLoading: () => false }))
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, options?: Record<string, unknown>) =>
      options ? `${key} ${JSON.stringify(options)}` : key
  })
}))

import { persistDoc } from '@/shared/lib/firestoreSync'
import { useProgramReportsStore } from '@/features/programReports/store/programReports.store'
import type { ProgramReportLineItem } from '@/features/programReports/types/programReports.types'
import { BadgeworkReports } from '@/features/programReports/pages/BadgeworkReports'
import { useBadgeworkSubmissionsStore } from '@/features/troopLeaderSubmissions/store/badgeworkSubmissions.store'
import type { LeaderBadgeworkSubmission } from '@/features/troopLeaderSubmissions/types/badgeworkSubmission.types'

// Badgework Reports filed on gspis-website are reviewed on their own Council Programs page:
// approving one copies its numbers into Program Reports (asking Add or Replace first when that
// district and month already has numbers); a refusal leaves the report pending.

const KEY = '2026-2027|4'

const badgeworkItem: ProgramReportLineItem = {
  id: 'id-1.b.1',
  section: 'badgework',
  code: '1.b.1',
  label: 'Badgework — Eight Point Challenge',
  shape: 'ageLevelBreakdown',
  scope: 'district',
  tracksGoalMetrics: true,
  districtMonthlyBreakdowns: { 'Vigan I': { [KEY]: { junior: 9 } } }
}

const report: LeaderBadgeworkSubmission = {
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
  tables: { '1.b.1': { earned: { junior: 5 } } }
}

function renderPage() {
  render(
    <MemoryRouter>
      <BadgeworkReports />
    </MemoryRouter>
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  permissions.granted = new Set(['view:programReports', 'manage:programReports'])
  useProgramReportsStore.setState({ lineItems: [badgeworkItem], hydrated: true })
  useBadgeworkSubmissionsStore.setState({ submissions: [report], hydrated: true })
})

describe('Badgework Reports page', () => {
  it('approves a report into Program Reports, asking Add or Replace first', () => {
    renderPage()
    expect(screen.getByText('Vigan I — November 2026')).toBeTruthy()

    fireEvent.click(screen.getByText('troopLeaderSubmissions.approveButton'))
    // That district and month already has numbers, and the report is one troop's: Add is suggested.
    expect(screen.getByText('badgeworkReports.modeTitle')).toBeTruthy()
    fireEvent.click(screen.getByText('badgeworkReports.continue'))
    fireEvent.click(screen.getByText('troopLeaderSubmissions.modal.confirmApproval'))

    expect(vi.mocked(persistDoc)).toHaveBeenCalledWith(
      'programReportLineItems',
      'id-1.b.1',
      expect.anything()
    )
    expect(
      useProgramReportsStore.getState().lineItems[0]?.districtMonthlyBreakdowns?.['Vigan I']?.[KEY]
    ).toEqual({ junior: 14 })
    expect(useBadgeworkSubmissionsStore.getState().submissions[0]?.status).toBe('approved')
  })

  it('leaves the report pending and says why when Program Reports no longer matches', () => {
    useProgramReportsStore.setState({ lineItems: [], hydrated: true })
    renderPage()

    fireEvent.click(screen.getByText('troopLeaderSubmissions.approveButton'))
    fireEvent.click(screen.getByText('troopLeaderSubmissions.modal.confirmApproval'))

    expect(toast.error).toHaveBeenCalledWith(
      'Program Reports has no Badgework item 1.b.1 — it may have been renamed. Fix the code there, then approve again.'
    )
    expect(useBadgeworkSubmissionsStore.getState().submissions[0]?.status).toBe('pending')
  })

  it('needs the manage Program Reports permission to approve', () => {
    permissions.granted = new Set(['view:programReports'])
    renderPage()
    expect(screen.getByText('Vigan I — November 2026')).toBeTruthy()
    expect(screen.queryByText('troopLeaderSubmissions.approveButton')).toBeNull()
  })
})
