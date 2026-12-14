import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/shared/lib/firestoreSync', () => ({
  persistDoc: vi.fn(),
  deleteDocById: vi.fn(),
  hydrateCollection: vi.fn(),
  reportHydrateFailure: vi.fn(),
  stripUndefined: <T>(d: T) => d
}))
vi.mock('@/app/store/auditLog.store', () => ({ appendAuditLog: vi.fn() }))
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }))
vi.mock('@/shared/lib/firebase', () => ({ auth: {}, db: {} }))

import { mergeTroopSubmission } from '@/features/troops/lib/mergeTroopSubmission'
import { useTroopsStore } from '@/features/troops/store/troops.store'
import { useTroopRegistrationStore } from '@/features/troopRegistration/store/troopRegistration.store'
import { useOrgSettingsStore } from '@/app/store/orgSettings.store'
import { todayLocalIso } from '@/shared/lib/utils'
import type { LeaderTroopSubmission } from '@/features/troopLeaderSubmissions/types/troopLeaderSubmission.types'

// Website-filed troop registrations (gspis-website) carry the full paper form — leaders table,
// patrol/grade/beneficiary per member, troop header, signatures. These pin that approval copies
// every one of them into the real records, while an app-shaped submission files exactly as before.

const system = {
  id: 'sub-1',
  submittedByUid: 'uid-1',
  submittedByEmail: 'ana@example.com',
  submittedByName: 'Ana Account',
  status: 'pending' as const,
  createdAt: '2026-11-20T08:00:00.000Z',
  updatedAt: '2026-11-20T08:00:00.000Z'
}

function legacySubmission(): LeaderTroopSubmission {
  return {
    ...system,
    leaderName: 'Ana Cruz',
    assistantLeaderName: 'Bea Lim',
    level: 'Junior',
    troopNumber: '101',
    members: [{ fullName: 'Carla Diaz', birthdate: '2015-03-02' }]
  }
}

function onlyRegistration() {
  const { registrations } = useTroopRegistrationStore.getState()
  expect(registrations).toHaveLength(1)
  return registrations[0]
}

beforeEach(() => {
  useTroopsStore.setState({ troops: [], scoutMembers: [] })
  useTroopRegistrationStore.setState({ registrations: [] })
  useOrgSettingsStore.setState({ membershipYearStartMonth: 6 })
})

describe('mergeTroopSubmission with website fields', () => {
  it('files a legacy submission exactly as before', () => {
    mergeTroopSubmission(legacySubmission())

    const registration = onlyRegistration()
    expect(registration.leaders).toEqual([
      { position: 'Troop Leader', name: 'Ana Cruz', trained: false, rboStatus: 'new' },
      { position: 'Co-Leader', name: 'Bea Lim', trained: false, rboStatus: 'new' }
    ])
    expect(registration.troopStatus).toBe('new')
    expect(registration.ageLevel).toBe('Junior')
    expect(registration.members[0]).toMatchObject({ patrol: '', regStatus: 'new' })
    expect(registration.submittedByName).toBe('Ana Cruz')
    expect(registration.dateApplied).toBe(todayLocalIso())
  })

  it('carries leaders, member details, troop header and signatures', () => {
    const leaders = [
      {
        position: 'Troop Leader',
        name: 'Ana Cruz',
        trained: true,
        rboStatus: 'old' as const,
        birthdate: '1980-01-01',
        beneficiary: 'Juan Cruz'
      },
      { position: 'Co-Leader', name: 'Bea Lim', trained: false, rboStatus: 'new' as const }
    ]
    mergeTroopSubmission({
      ...legacySubmission(),
      leaders,
      members: [
        {
          fullName: 'Carla Diaz',
          birthdate: '2015-03-02',
          gradeYear: 'IV',
          beneficiary: 'Maria Diaz',
          patrol: 'Sampaguita',
          regStatus: 're-reg'
        }
      ],
      ageLevel: 'Junior',
      troopStatus: 're-registered',
      troopType: 'community',
      completeMailingAddress: 'Brgy. 1, Vigan City',
      troopBirthday: '2001-08-22',
      districtCommitteeName: 'Vigan I',
      barangayCommitteeName: 'Brgy. 1 BC',
      schoolYear: '2025-2026',
      dateApplied: '2026-11-20',
      signedByName: 'Ana C. Cruz',
      signedByDate: '2026-11-20',
      notedByName: 'P. Santos',
      notedByDate: '2026-11-21'
    })

    const registration = onlyRegistration()
    expect(registration.leaders).toEqual(leaders)
    expect(registration.members[0]).toMatchObject({
      patrol: 'Sampaguita',
      gradeYear: 'IV',
      beneficiary: 'Maria Diaz',
      regStatus: 're-reg'
    })
    expect(registration.remittance.membershipFeeGirlsReReg).toBe(1)
    expect(registration.remittance.membershipFeeGirlsNew).toBe(0)
    expect(registration.troopStatus).toBe('re-registered')
    expect(registration.schoolYear).toBe('2025-2026')
    expect(registration.dateApplied).toBe('2026-11-20')
    expect(registration.submittedByName).toBe('Ana C. Cruz')
    expect(registration.submittedByDate).toBe('2026-11-20')
    expect(registration.notedByName).toBe('P. Santos')
    expect(registration.notedByDate).toBe('2026-11-21')

    const { troops, scoutMembers } = useTroopsStore.getState()
    expect(troops).toHaveLength(1)
    expect(troops[0]).toMatchObject({
      troopType: 'community',
      completeMailingAddress: 'Brgy. 1, Vigan City',
      troopBirthday: '2001-08-22',
      districtCommitteeName: 'Vigan I',
      barangayCommitteeName: 'Brgy. 1 BC',
      leaderRboStatus: 'old',
      leaderBeneficiary: 'Juan Cruz'
    })
    expect(scoutMembers).toHaveLength(1)
    expect(scoutMembers[0]).toMatchObject({
      patrol: 'Sampaguita',
      gradeYear: 'IV',
      beneficiary: 'Maria Diaz'
    })
  })

  it('a roster match is re-reg even when the applicant ticked New', () => {
    useTroopsStore.setState({
      troops: [
        {
          id: 'troop-101',
          troopNumber: '101',
          level: 'Junior',
          leaderName: 'Ana Cruz',
          isActive: true
        }
      ],
      scoutMembers: [
        {
          id: 'sm-carla',
          troopId: 'troop-101',
          fullName: 'Carla Diaz',
          birthdate: '2015-03-02',
          membershipYear: '2025-2026',
          renewedAt: '2025-06-10',
          isActive: true
        }
      ]
    })

    mergeTroopSubmission({
      ...legacySubmission(),
      members: [{ fullName: 'Carla Diaz', birthdate: '2015-03-02', regStatus: 'new' }]
    })

    expect(onlyRegistration().members[0].regStatus).toBe('re-reg')
  })

  it('drops blank leader rows', () => {
    mergeTroopSubmission({
      ...legacySubmission(),
      leaders: [
        { position: 'Troop Leader', name: 'Ana Cruz', trained: false, rboStatus: 'new' },
        { position: 'Co-Leader', name: '  ', trained: false, rboStatus: 'new' }
      ]
    })

    expect(onlyRegistration().leaders).toHaveLength(1)
  })
})

// Thinking Day is once a school year — a second filing that year (added members) was already
// charged it on the first.
describe('mergeTroopSubmission Thinking Day on a re-filing', () => {
  function thinkingDayFees() {
    return useTroopRegistrationStore
      .getState()
      .registrations.map((r) => r.remittance.thinkingDayFee)
  }

  it('leaves Thinking Day off a second filing in the same school year', () => {
    mergeTroopSubmission({ ...legacySubmission(), schoolYear: '2026-2027' })
    mergeTroopSubmission({
      ...legacySubmission(),
      schoolYear: '2026-2027',
      members: [{ fullName: 'Dina Uy', birthdate: '2015-08-08' }]
    })

    expect(thinkingDayFees().sort()).toEqual([0, 10])
  })

  it('keeps Thinking Day on the first filing of a new school year', () => {
    mergeTroopSubmission({ ...legacySubmission(), schoolYear: '2025-2026' })
    mergeTroopSubmission({ ...legacySubmission(), schoolYear: '2026-2027' })

    expect(thinkingDayFees()).toEqual([10, 10])
  })

  it('keeps Thinking Day for a different troop filing the same school year', () => {
    mergeTroopSubmission({ ...legacySubmission(), schoolYear: '2026-2027' })
    mergeTroopSubmission({ ...legacySubmission(), troopNumber: '202', schoolYear: '2026-2027' })

    expect(thinkingDayFees()).toEqual([10, 10])
  })
})
