import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { act, renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { useRefreshReportSources } from '@/features/accounting/hooks/useRefreshReportSources'
import { useAssociateMemberRegistrationStore } from '@/features/associateMember/store/associateMemberRegistration.store'
import { useAssociateMemberStore } from '@/features/associateMember/store/associateMember.store'
import { useBanksStore } from '@/features/scrd/store/banks.store'
import { useBarangayCommitteeStore } from '@/features/barangayCommittee/store/barangayCommittee.store'
import { useDailyCollectionsStore } from '@/features/accounting/store/dailyCollections.store'
import { useDistrictCommitteeStore } from '@/features/districtCommittee/store/districtCommittee.store'
import { useHonoraryMemberRegistrationStore } from '@/features/honoraryMember/store/honoraryMemberRegistration.store'
import { useHonoraryMemberStore } from '@/features/honoraryMember/store/honoraryMember.store'
import { useIccgMemberStore } from '@/features/iccgRegistration/store/iccgMember.store'
import { useOavfMemberStore } from '@/features/oavf/store/oavfMember.store'
import { useOavfStore } from '@/features/oavf/store/oavf.store'
import { usePOSStore } from '@/features/pos/store/pos.store'
import { useRentalsStore } from '@/features/rentals/store/rentals.store'
import { useTrefoilGuildStore } from '@/features/trefoilGuild/store/trefoilGuild.store'
import { useTroopRegistrationStore } from '@/features/troopRegistration/store/troopRegistration.store'
import { useTroopsStore } from '@/features/troops/store/troops.store'
import { useVouchersStore } from '@/features/vouchers/store/vouchers.store'

const SRC = join(__dirname, '../../renderer/src')
const read = (path: string) => readFileSync(join(SRC, path), 'utf8')
const storesIn = (source: string) => new Set(source.match(/\buse[A-Z]\w*Store\b/g) ?? [])

// The signed-in user, not report data, so there's nothing to reload.
const NOT_REPORT_DATA = new Set(['useAppStore'])

describe('Reports refresh', () => {
  it('reloads every store a report reads, so none is left on an old load', () => {
    const read_by_reports = new Set([
      ...storesIn(read('features/accounting/hooks/useIncomeStatementTab.ts')),
      ...storesIn(read('features/accounting/hooks/useDailyCollectionsTab.ts')),
      ...storesIn(read('features/scrd/hooks/useCashReceiptRows.ts'))
    ])
    const refreshed = storesIn(read('features/accounting/hooks/useRefreshReportSources.ts'))
    const missing = [...read_by_reports].filter(
      (store) => !NOT_REPORT_DATA.has(store) && !refreshed.has(store)
    )
    expect(missing).toEqual([])
  })

  it('forces each of them to reload from Firestore', async () => {
    const stores = [
      useVouchersStore,
      usePOSStore,
      useRentalsStore,
      useTroopsStore,
      useTroopRegistrationStore,
      useDailyCollectionsStore,
      useBanksStore,
      useBarangayCommitteeStore,
      useDistrictCommitteeStore,
      useTrefoilGuildStore,
      useOavfStore,
      useOavfMemberStore,
      useIccgMemberStore,
      useHonoraryMemberRegistrationStore,
      useHonoraryMemberStore,
      useAssociateMemberRegistrationStore,
      useAssociateMemberStore
    ]
    const spies = stores.map((store) => {
      const hydrate = vi.fn(async () => {})
      store.setState({ hydrate } as never)
      return hydrate
    })

    const { result } = renderHook(() => useRefreshReportSources())
    await act(() => result.current())

    for (const hydrate of spies) expect(hydrate).toHaveBeenCalledWith(true)
  })
})
