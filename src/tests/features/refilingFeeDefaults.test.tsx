import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en' } })
}))
vi.mock('@/shared/lib/firestoreSync', () => ({
  persistDoc: vi.fn(),
  deleteDocById: vi.fn(),
  hydrateCollection: vi.fn(),
  reportHydrateFailure: vi.fn(),
  stripUndefined: <T,>(d: T) => d
}))
vi.mock('@/shared/lib/firebase', () => ({ auth: {}, db: {} }))
vi.mock('@/app/store/auditLog.store', () => ({ appendAuditLog: vi.fn() }))
vi.mock('@/app/hooks/useToast', () => ({
  useToast: () => ({ success: vi.fn(), error: vi.fn() })
}))
vi.mock('@/app/hooks/usePermissions', () => ({
  usePermissions: () => ({ hasPermission: () => true })
}))

import { useOrgSettingsStore } from '@/app/store/orgSettings.store'
import { getMembershipYearLabel } from '@/features/troops/lib/membershipYear'
import { useTroopsStore } from '@/features/troops/store/troops.store'
import { useTrainingProfilesStore } from '@/features/trainingProfiles/store/trainingProfiles.store'
import { useTroopRegistrationForm } from '@/features/troopRegistration/hooks/useTroopRegistrationForm'
import { useTroopRegistrationStore } from '@/features/troopRegistration/store/troopRegistration.store'
import {
  emptyRemittance,
  type TroopRegistration
} from '@/features/troopRegistration/types/troopRegistration.types'
import { useBarangayCommitteeRegistrationForm } from '@/features/barangayCommittee/hooks/useBarangayCommitteeRegistrationForm'
import { useBarangayCommitteeStore } from '@/features/barangayCommittee/store/barangayCommittee.store'
import { useBarangayCommitteeRegistrationStore } from '@/features/barangayCommittee/store/barangayCommitteeRegistration.store'
import { emptyRemittance as emptyBcRemittance } from '@/features/barangayCommittee/types/barangayCommitteeRegistration.types'
import { useDistrictCommitteeRegistrationForm } from '@/features/districtCommittee/hooks/useDistrictCommitteeRegistrationForm'
import { useDistrictCommitteeStore } from '@/features/districtCommittee/store/districtCommittee.store'
import { useDistrictCommitteeRegistrationStore } from '@/features/districtCommittee/store/districtCommitteeRegistration.store'
import { emptyRemittance as emptyDcRemittance } from '@/features/districtCommittee/types/districtCommitteeRegistration.types'
import { useTrefoilGuildRegistrationForm } from '@/features/trefoilGuild/hooks/useTrefoilGuildRegistrationForm'
import { useTrefoilGuildStore } from '@/features/trefoilGuild/store/trefoilGuild.store'
import { useTrefoilGuildRegistrationStore } from '@/features/trefoilGuild/store/trefoilGuildRegistration.store'
import { emptyRemittance as emptyTgRemittance } from '@/features/trefoilGuild/types/trefoilGuildRegistration.types'

// Troop Fee, Thinking Day and the committees' Group Fee are once a school year. A group filing
// again that year (to add members) was already charged them on its first filing, so a New
// registration for it starts those fees blank; a first filing keeps the Council's standard rates.

const START_MONTH = 6
const THIS_YEAR = getMembershipYearLabel(START_MONTH)
const LAST_YEAR = '2000-2001'
const STAMP = '2026-09-01T00:00:00.000Z'

/** Mounts a form hook the way its New page does — at `.../new`. */
function newForm<T>(useForm: () => T) {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <MemoryRouter initialEntries={['/form/new']}>
      <Routes>
        <Route path="/form/:id" element={children} />
      </Routes>
    </MemoryRouter>
  )
  return renderHook(useForm, { wrapper })
}

function filed(fields: { id: string; schoolYear: string }) {
  return {
    ...fields,
    dateApplied: '2026-09-01',
    members: [],
    submittedByName: 'Leader',
    cardsIssued: {},
    createdAt: STAMP,
    updatedAt: STAMP
  }
}

beforeEach(() => {
  useOrgSettingsStore.setState({ membershipYearStartMonth: START_MONTH })
  useTrainingProfilesStore.setState({ profiles: [] })
  useTroopsStore.setState({
    troops: [
      { id: 'troop-10', troopNumber: '10', level: 'Junior', leaderName: 'Ana', isActive: true },
      { id: 'troop-20', troopNumber: '20', level: 'Junior', leaderName: 'Bea', isActive: true }
    ],
    scoutMembers: []
  })
  useTroopRegistrationStore.setState({ registrations: [] })
  useBarangayCommitteeStore.setState({
    committees: [{ id: 'bc-1', name: 'Ayusan', isActive: true }],
    members: []
  })
  useBarangayCommitteeRegistrationStore.setState({ registrations: [] })
  useDistrictCommitteeStore.setState({
    committees: [{ id: 'dc-1', name: 'Sinait', isActive: true }],
    members: []
  })
  useDistrictCommitteeRegistrationStore.setState({ registrations: [] })
  useTrefoilGuildStore.setState({
    guilds: [{ id: 'tg-1', name: 'Vigan Guild', isActive: true }],
    members: []
  })
  useTrefoilGuildRegistrationStore.setState({ registrations: [] })
})

describe('New troop registration fees', () => {
  function troopFiled(troopId: string, schoolYear: string) {
    const registration: TroopRegistration = {
      ...filed({ id: `reg-${troopId}`, schoolYear }),
      troopId,
      troopStatus: 'new',
      ageLevel: 'Junior',
      leaders: [],
      remittance: emptyRemittance(),
      troopFee: 7.5
    }
    useTroopRegistrationStore.setState((s) => ({
      registrations: [...s.registrations, registration]
    }))
  }

  it('starts Troop Fee and Thinking Day blank for a troop that already filed this school year', () => {
    troopFiled('troop-10', THIS_YEAR)
    const { result } = newForm(useTroopRegistrationForm)

    act(() => result.current.setTroopNo('10'))

    expect(result.current.troopFee).toBe('')
    expect(result.current.remittance.thinkingDayFee).toBe(0)
  })

  it('keeps the standard rates for a troop whose filings are from an earlier school year', () => {
    troopFiled('troop-10', LAST_YEAR)
    const { result } = newForm(useTroopRegistrationForm)

    act(() => result.current.setTroopNo('10'))

    expect(result.current.troopFee).toBe('7.50')
    expect(result.current.remittance.thinkingDayFee).toBe(10)
  })

  it('puts the standard rates back once the Troop # moves off a troop that already filed', () => {
    troopFiled('troop-10', THIS_YEAR)
    const { result } = newForm(useTroopRegistrationForm)

    act(() => result.current.setTroopNo('10'))
    act(() => result.current.setTroopNo('101'))

    expect(result.current.troopFee).toBe('7.50')
    expect(result.current.remittance.thinkingDayFee).toBe(10)
  })

  it('puts the standard rates back for another troop that has not filed this school year', () => {
    troopFiled('troop-10', THIS_YEAR)
    const { result } = newForm(useTroopRegistrationForm)

    act(() => result.current.setTroopNo('10'))
    act(() => result.current.setTroopNo('20'))

    expect(result.current.troopFee).toBe('7.50')
    expect(result.current.remittance.thinkingDayFee).toBe(10)
  })
})

describe('New committee registration Group Fee', () => {
  it('starts blank for a Barangay Committee that already filed this school year', () => {
    useBarangayCommitteeRegistrationStore.setState({
      registrations: [
        {
          ...filed({ id: 'bc-reg', schoolYear: THIS_YEAR }),
          barangayCommitteeId: 'bc-1',
          registrationStatus: 'new',
          remittance: emptyBcRemittance()
        }
      ]
    })
    const { result } = newForm(useBarangayCommitteeRegistrationForm)

    act(() => result.current.setCommitteeName('Ayusan'))
    expect(result.current.bcGroupFee).toBe('')

    act(() => result.current.setCommitteeName('Ayusan II'))
    expect(result.current.bcGroupFee).toBe('15.00')
  })

  it('keeps the Barangay Committee rate when its filings are from an earlier school year', () => {
    useBarangayCommitteeRegistrationStore.setState({
      registrations: [
        {
          ...filed({ id: 'bc-reg', schoolYear: LAST_YEAR }),
          barangayCommitteeId: 'bc-1',
          registrationStatus: 'new',
          remittance: emptyBcRemittance()
        }
      ]
    })
    const { result } = newForm(useBarangayCommitteeRegistrationForm)

    act(() => result.current.setCommitteeName('Ayusan'))

    expect(result.current.bcGroupFee).toBe('15.00')
  })

  it('starts blank for a District Committee that already filed this school year', () => {
    useDistrictCommitteeRegistrationStore.setState({
      registrations: [
        {
          ...filed({ id: 'dc-reg', schoolYear: THIS_YEAR }),
          districtCommitteeId: 'dc-1',
          registrationStatus: 'new',
          remittance: emptyDcRemittance()
        }
      ]
    })
    const { result } = newForm(useDistrictCommitteeRegistrationForm)

    act(() => result.current.setCommitteeName('Sinait'))
    expect(result.current.dcGroupFee).toBe('')

    act(() => result.current.setCommitteeName('Sinait II'))
    expect(result.current.dcGroupFee).toBe('22.50')
  })

  it('starts blank for a Trefoil Guild that already filed this school year', () => {
    useTrefoilGuildRegistrationStore.setState({
      registrations: [
        {
          ...filed({ id: 'tg-reg', schoolYear: THIS_YEAR }),
          trefoilGuildId: 'tg-1',
          registrationStatus: 'new',
          remittance: emptyTgRemittance()
        }
      ]
    })
    const { result } = newForm(useTrefoilGuildRegistrationForm)

    act(() => result.current.setGuildName('Vigan Guild'))
    expect(result.current.tgGroupFee).toBe('')

    act(() => result.current.setGuildName('Vigan Guild II'))
    expect(result.current.tgGroupFee).toBe('200.00')
  })
})
