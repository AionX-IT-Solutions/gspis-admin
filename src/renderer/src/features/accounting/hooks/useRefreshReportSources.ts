import { useCallback } from 'react'
import { useAssociateMemberRegistrationStore } from '@/features/associateMember/store/associateMemberRegistration.store'
import { useAssociateMemberStore } from '@/features/associateMember/store/associateMember.store'
import { useBarangayCommitteeStore } from '@/features/barangayCommittee/store/barangayCommittee.store'
import { useDistrictCommitteeStore } from '@/features/districtCommittee/store/districtCommittee.store'
import { useHonoraryMemberRegistrationStore } from '@/features/honoraryMember/store/honoraryMemberRegistration.store'
import { useHonoraryMemberStore } from '@/features/honoraryMember/store/honoraryMember.store'
import { useIccgMemberStore } from '@/features/iccgRegistration/store/iccgMember.store'
import { useOavfMemberStore } from '@/features/oavf/store/oavfMember.store'
import { useOavfStore } from '@/features/oavf/store/oavf.store'
import { usePOSStore } from '@/features/pos/store/pos.store'
import { useRentalsStore } from '@/features/rentals/store/rentals.store'
import { useBanksStore } from '@/features/scrd/store/banks.store'
import { useTrefoilGuildStore } from '@/features/trefoilGuild/store/trefoilGuild.store'
import { useTroopRegistrationStore } from '@/features/troopRegistration/store/troopRegistration.store'
import { useTroopsStore } from '@/features/troops/store/troops.store'
import { useVouchersStore } from '@/features/vouchers/store/vouchers.store'
import { useDailyCollectionsStore } from '../store/dailyCollections.store'

/** Reloads every collection Reports reads: Profit & Loss and Daily Collections, and the Cash
 *  Receipts rows both take through useCashReceiptRows. This app loads each collection once at
 *  startup while gspis-app stays live, so a report on an old load disagrees with the phone, e.g.
 *  a payment recorded there after this app was opened. */
export function useRefreshReportSources(): () => Promise<void> {
  const hydrateVouchers = useVouchersStore((s) => s.hydrate)
  const hydratePOS = usePOSStore((s) => s.hydrate)
  const hydrateRentals = useRentalsStore((s) => s.hydrate)
  const hydrateTroops = useTroopsStore((s) => s.hydrate)
  const hydrateTroopRegistrations = useTroopRegistrationStore((s) => s.hydrate)
  const hydrateDailyCollections = useDailyCollectionsStore((s) => s.hydrate)
  const hydrateBanks = useBanksStore((s) => s.hydrate)
  const hydrateBarangayCommittees = useBarangayCommitteeStore((s) => s.hydrate)
  const hydrateDistrictCommittees = useDistrictCommitteeStore((s) => s.hydrate)
  const hydrateTrefoilGuilds = useTrefoilGuildStore((s) => s.hydrate)
  const hydrateOavf = useOavfStore((s) => s.hydrate)
  const hydrateOavfMembers = useOavfMemberStore((s) => s.hydrate)
  const hydrateIccgMembers = useIccgMemberStore((s) => s.hydrate)
  const hydrateHonoraryRegistrations = useHonoraryMemberRegistrationStore((s) => s.hydrate)
  const hydrateHonoraryMembers = useHonoraryMemberStore((s) => s.hydrate)
  const hydrateAssociateRegistrations = useAssociateMemberRegistrationStore((s) => s.hydrate)
  const hydrateAssociateMembers = useAssociateMemberStore((s) => s.hydrate)

  return useCallback(async () => {
    await Promise.all([
      hydrateVouchers(true),
      hydratePOS(true),
      hydrateRentals(true),
      hydrateTroops(true),
      hydrateTroopRegistrations(true),
      hydrateDailyCollections(true),
      hydrateBanks(true),
      hydrateBarangayCommittees(true),
      hydrateDistrictCommittees(true),
      hydrateTrefoilGuilds(true),
      hydrateOavf(true),
      hydrateOavfMembers(true),
      hydrateIccgMembers(true),
      hydrateHonoraryRegistrations(true),
      hydrateHonoraryMembers(true),
      hydrateAssociateRegistrations(true),
      hydrateAssociateMembers(true)
    ])
  }, [
    hydrateVouchers,
    hydratePOS,
    hydrateRentals,
    hydrateTroops,
    hydrateTroopRegistrations,
    hydrateDailyCollections,
    hydrateBanks,
    hydrateBarangayCommittees,
    hydrateDistrictCommittees,
    hydrateTrefoilGuilds,
    hydrateOavf,
    hydrateOavfMembers,
    hydrateIccgMembers,
    hydrateHonoraryRegistrations,
    hydrateHonoraryMembers,
    hydrateAssociateRegistrations,
    hydrateAssociateMembers
  ])
}
